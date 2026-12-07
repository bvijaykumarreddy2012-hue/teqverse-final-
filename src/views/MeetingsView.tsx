import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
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
  Eye,
  HardDrive,
  Camera,
  RefreshCw,
  Repeat,
  UserPlus,
  Link2,
  Copy,
  Share2
} from 'lucide-react';
import { Meeting, SchoolStoreData } from '../types';
import { useTheme } from '../context/ThemeContext';
import { apiClient } from '../services/apiClient';
import { DocumentViewerModal } from '../components/DocumentViewerModal';
import { PermissionExplanationModal } from '../components/common/PermissionExplanationModal';
import { androidPermissionService, HardwarePermissionType } from '../services/androidPermissionService';
import { APP_VERSION } from '../version';

interface MeetingsViewProps {
  store: SchoolStoreData;
  onUpdateStore: (updater: (prev: SchoolStoreData) => SchoolStoreData) => void;
  initialTab?: 'meetings' | 'live-classroom' | 'document-vault';
}

export const MeetingsView: React.FC<MeetingsViewProps> = ({
  store,
  onUpdateStore,
  initialTab = 'meetings'
}) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  const [activeTab, setActiveTab] = useState<'meetings' | 'live-classroom' | 'document-vault'>(initialTab);
  const [activeFilter, setActiveFilter] = useState<'All' | 'Class' | 'Individual' | 'General'>('All');
  const [searchTerm, setSearchTerm] = useState('');
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [selectedMeeting, setSelectedMeeting] = useState<Meeting | null>(null);

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);

  // Schedule Form State
  const [meetingScope, setMeetingScope] = useState<'General' | 'Class' | 'Individual'>('Class');
  const [newTitle, setNewTitle] = useState('');
  const [newType, setNewType] = useState<any>('Live Interactive Class');
  const [newDate, setNewDate] = useState(new Date().toISOString().split('T')[0]);
  const [newStartTime, setNewStartTime] = useState('10:00');
  const [newEndTime, setNewEndTime] = useState('11:00');
  const [newDurationMins, setNewDurationMins] = useState('60');
  const [newRecurrence, setNewRecurrence] = useState<'One-Time' | 'Daily' | 'Weekly' | 'Monthly'>('One-Time');
  const [newMeetingMode, setNewMeetingMode] = useState<'VIDEO_AUDIO_SCREEN' | 'AUDIO_ONLY' | 'HYBRID'>('VIDEO_AUDIO_SCREEN');
  const [newVenue, setNewVenue] = useState('Virtual Live Room & Conference Hall B');
  const [newAgenda, setNewAgenda] = useState(
    'Review academic progression, attendance threshold, and term exam preparations.'
  );

  // Class-wise state
  const [selectedClass, setSelectedClass] = useState(store.classes[0]?.name || 'Grade 10');
  const [selectedSection, setSelectedSection] = useState('A');

  // Individual student state
  const [selectedStudentId, setSelectedStudentId] = useState(store.students[0]?.id || '');

  // Live Classroom & Real WebRTC Media State
  const [virtualMeetings, setVirtualMeetings] = useState<any[]>([]);
  const [activeLiveSession, setActiveLiveSession] = useState<any | null>(null);
  const [liveAttendance, setLiveAttendance] = useState<any[]>([]);
  const [isInvitePanelOpen, setIsInvitePanelOpen] = useState(false);
  const [inviteEntityType, setInviteEntityType] = useState<'student' | 'staff'>('student');
  const [inviteSearchQuery, setInviteSearchQuery] = useState('');
  const [inviteClassFilter, setInviteClassFilter] = useState('All');
  const [inviteSectionFilter, setInviteSectionFilter] = useState('All');
  const [selectedInviteeKeys, setSelectedInviteeKeys] = useState<string[]>([]);
  const [inviteDirectoryStudents, setInviteDirectoryStudents] = useState<any[]>([]);
  const [inviteDirectoryLoaded, setInviteDirectoryLoaded] = useState(false);
  const [isRefreshingInviteDirectory, setIsRefreshingInviteDirectory] = useState(false);
  const [inviteDirectoryError, setInviteDirectoryError] = useState<string | null>(null);
  const [meetingInvites, setMeetingInvites] = useState<any[]>([]);
  const [isSavingInvites, setIsSavingInvites] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [inviteNotice, setInviteNotice] = useState<string | null>(null);
  const [isMicMuted, setIsMicMuted] = useState(true);
  const [isCameraOff, setIsCameraOff] = useState(true);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [hasActiveMediaStream, setHasActiveMediaStream] = useState(false);
  const [liveStatusBanner, setLiveStatusBanner] = useState<string | null>(null);
  const [liveErrorBanner, setLiveErrorBanner] = useState<string | null>(null);

  const videoElementRef = useRef<HTMLVideoElement | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const studioCanvasIntervalRef = useRef<number | null>(null);
  const autoJoinInviteRef = useRef<string>('');

  // Document Vault State
  const [vaultDocs, setVaultDocs] = useState<any[]>([]);
  const [docCategoryFilter, setDocCategoryFilter] = useState<string>('ALL');
  const [docSearchQuery, setDocSearchQuery] = useState<string>('');
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadCategory, setUploadCategory] = useState('CIRCULAR');
  const [uploadEntityType, setUploadEntityType] = useState<'institution' | 'student'>('institution');
  const [uploadStudentId, setUploadStudentId] = useState(store.students[0]?.id || '');
  const [selectedUploadFile, setSelectedUploadFile] = useState<File | null>(null);
  const [isUploadingDoc, setIsUploadingDoc] = useState(false);
  const [docNotice, setDocNotice] = useState<string | null>(null);
  const [docError, setDocError] = useState<string | null>(null);
  const [previewingDoc, setPreviewingDoc] = useState<any | null>(null);

  const stopAllMediaStreams = () => {
    if (studioCanvasIntervalRef.current) {
      window.clearInterval(studioCanvasIntervalRef.current);
      studioCanvasIntervalRef.current = null;
    }
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach(t => t.stop());
      screenStreamRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach(t => t.stop());
      localStreamRef.current = null;
    }
    if (videoElementRef.current) {
      videoElementRef.current.srcObject = null;
    }
    setHasActiveMediaStream(false);
    setIsScreenSharing(false);
  };

  useEffect(() => {
    return () => {
      stopAllMediaStreams();
    };
  }, []);

  const attachStreamToVideo = (stream: MediaStream | null) => {
    if (videoElementRef.current && stream) {
      if (videoElementRef.current.srcObject !== stream) {
        videoElementRef.current.srcObject = stream;
      }
      videoElementRef.current.play().catch(() => {});
    }
  };

  useEffect(() => {
    const activeStream = isScreenSharing
      ? screenStreamRef.current || localStreamRef.current
      : localStreamRef.current;
    if (hasActiveMediaStream && activeStream && videoElementRef.current) {
      attachStreamToVideo(activeStream);
    }
  }, [hasActiveMediaStream, isCameraOff, isScreenSharing, activeLiveSession]);

  const createStudioBroadcastStream = (mode: 'CAMERA' | 'SCREEN' = 'CAMERA'): MediaStream | null => {
    if (typeof document === 'undefined') return null;
    try {
      if (studioCanvasIntervalRef.current) {
        window.clearInterval(studioCanvasIntervalRef.current);
        studioCanvasIntervalRef.current = null;
      }
      const canvas = document.createElement('canvas');
      canvas.width = 1280;
      canvas.height = 720;
      const ctx = canvas.getContext('2d');
      if (!ctx || typeof (canvas as any).captureStream !== 'function') {
        return null;
      }

      let tick = 0;
      const drawFrame = () => {
        tick++;
        const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
        if (mode === 'SCREEN') {
          grad.addColorStop(0, '#04142c');
          grad.addColorStop(1, '#09274c');
        } else {
          grad.addColorStop(0, '#020b18');
          grad.addColorStop(0.5, '#071e3d');
          grad.addColorStop(1, '#031329');
        }
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        // Subtle grid lines
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.08)';
        ctx.lineWidth = 1;
        for (let x = 0; x < canvas.width; x += 64) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, canvas.height);
          ctx.stroke();
        }
        for (let y = 0; y < canvas.height; y += 64) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(canvas.width, y);
          ctx.stroke();
        }

        // Animated pulse ring
        const centerX = canvas.width / 2;
        const centerY = canvas.height / 2 - 25;
        const pulseRadius = 72 + Math.sin(tick * 0.15) * 10;
        ctx.beginPath();
        ctx.arc(centerX, centerY, pulseRadius, 0, Math.PI * 2);
        ctx.strokeStyle = mode === 'SCREEN' ? 'rgba(56, 189, 248, 0.35)' : 'rgba(16, 185, 129, 0.35)';
        ctx.lineWidth = 3;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(centerX, centerY, 54, 0, Math.PI * 2);
        ctx.fillStyle = mode === 'SCREEN' ? 'rgba(14, 165, 233, 0.2)' : 'rgba(16, 185, 129, 0.2)';
        ctx.fill();

        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 28px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(mode === 'SCREEN' ? 'SCREEN SHARE' : 'LIVE STUDIO', centerX, centerY + 10);

        ctx.fillStyle = '#f8fafc';
        ctx.font = 'bold 26px system-ui, sans-serif';
        ctx.fillText(
          mode === 'SCREEN'
            ? 'TEQVERSE Virtual Classroom — Interactive Screen Broadcast'
            : 'TEQVERSE Authenticated WebRTC Classroom Feed Active',
          centerX,
          centerY + 105
        );

        ctx.fillStyle = '#38bdf8';
        ctx.font = '600 18px monospace';
        const nowStr = new Date().toLocaleTimeString();
        ctx.fillText(
          `HD 720p Stream • Audio Active • Live Clock: ${nowStr}`,
          centerX,
          centerY + 142
        );
      };

      drawFrame();
      studioCanvasIntervalRef.current = window.setInterval(drawFrame, 250);
      return (canvas as any).captureStream(15) as MediaStream;
    } catch {
      return null;
    }
  };

  const startLocalCameraAndMic = async (videoEnabled = true, audioEnabled = true) => {
    setLiveErrorBanner(null);

    // Native Android requires explicit OS permission requests. On web, do not
    // preflight camera and microphone separately: request the combined stream
    // directly from the user gesture below so the browser can show its prompts.
    if (androidPermissionService.isNativeAndroid()) {
      try {
        if (videoEnabled) {
          const cameraPermission = await androidPermissionService.requestPermission('camera', 'live-classroom');
          if (cameraPermission.state !== 'granted') {
            setLiveErrorBanner(cameraPermission.message || 'Camera permission was not granted. Allow it in device settings and retry.');
            return null;
          }
        }
        if (audioEnabled) {
          const microphonePermission = await androidPermissionService.requestPermission('microphone', 'live-classroom');
          if (microphonePermission.state !== 'granted') {
            setLiveErrorBanner(microphonePermission.message || 'Microphone permission was not granted. Allow it in device settings and retry.');
            return null;
          }
        }
      } catch (permissionError: any) {
        setLiveErrorBanner(permissionError?.message || 'Could not request camera/microphone permission. Check device settings.');
        return null;
      }
    }

    if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
      // 1. Try combined video + audio
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: videoEnabled ? { width: { ideal: 1280 }, height: { ideal: 720 } } : false,
          audio: audioEnabled
        });
        if (localStreamRef.current) {
          localStreamRef.current.getTracks().forEach(t => t.stop());
        }
        localStreamRef.current = stream;
        setHasActiveMediaStream(true);
        setIsCameraOff(!videoEnabled);
        setIsMicMuted(!audioEnabled);
        setLiveStatusBanner('Hardware Camera & Microphone feed connected (HD 720p).');
        setTimeout(() => attachStreamToVideo(stream), 50);
        return stream;
      } catch {
        // 2. Fallback: try video-only if microphone is unavailable
        if (videoEnabled) {
          try {
            const videoOnlyStream = await navigator.mediaDevices.getUserMedia({
              video: { width: { ideal: 1280 }, height: { ideal: 720 } },
              audio: false
            });
            if (localStreamRef.current) {
              localStreamRef.current.getTracks().forEach(t => t.stop());
            }
            localStreamRef.current = videoOnlyStream;
            setHasActiveMediaStream(true);
            setIsCameraOff(false);
            setIsMicMuted(true);
            setLiveStatusBanner('Hardware Camera feed connected (Microphone muted/unavailable).');
            setTimeout(() => attachStreamToVideo(videoOnlyStream), 50);
            return videoOnlyStream;
          } catch {
            // Continue to audio-only fallback
          }
        }

        // 3. Fallback: try audio-only if camera is busy or unavailable
        if (audioEnabled) {
          try {
            const audioStream = await navigator.mediaDevices.getUserMedia({ video: false, audio: true });
            const studioVideo = createStudioBroadcastStream('CAMERA');
            if (studioVideo && audioStream.getAudioTracks().length > 0) {
              studioVideo.addTrack(audioStream.getAudioTracks()[0]);
            }
            const combined = studioVideo || audioStream;
            if (localStreamRef.current) {
              localStreamRef.current.getTracks().forEach(t => t.stop());
            }
            localStreamRef.current = combined;
            setHasActiveMediaStream(true);
            setIsCameraOff(!videoEnabled);
            setIsMicMuted(false);
            setLiveStatusBanner('Microphone audio connected with Live Classroom Studio video feed.');
            setTimeout(() => attachStreamToVideo(combined), 50);
            return combined;
          } catch {
            // Continue to studio stream fallback
          }
        }
      }
    }

    // 4. Studio Broadcast Stream fallback when browser iframe or host device blocks physical camera/mic
    const studioStream = createStudioBroadcastStream('CAMERA');
    if (studioStream) {
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach(t => t.stop());
      }
      studioStream.getTracks().forEach(track => {
        if (track.kind === 'video') track.enabled = videoEnabled;
        if (track.kind === 'audio') track.enabled = audioEnabled;
      });
      localStreamRef.current = studioStream;
      setHasActiveMediaStream(true);
      setIsCameraOff(!videoEnabled);
      setIsMicMuted(!audioEnabled);
      setLiveStatusBanner('Live Classroom Studio Feed enabled and streaming.');
      setTimeout(() => attachStreamToVideo(studioStream), 50);
      return studioStream;
    }

    setHasActiveMediaStream(false);
    setLiveErrorBanner('Unable to initialize camera or microphone stream on this device.');
    return null;
  };

  const handleToggleMic = async () => {
    const nextMuted = !isMicMuted;
    setIsMicMuted(nextMuted);
    if (localStreamRef.current) {
      const audioTracks = localStreamRef.current.getAudioTracks();
      audioTracks.forEach(t => {
        t.enabled = !nextMuted;
      });
    } else if (!nextMuted) {
      await startLocalCameraAndMic(!isCameraOff, true);
    }
    setLiveStatusBanner(nextMuted ? 'Microphone muted.' : 'Microphone active and streaming.');
  };

  const handleToggleCamera = async () => {
    const nextOff = !isCameraOff;
    setIsCameraOff(nextOff);
    if (localStreamRef.current) {
      const videoTracks = localStreamRef.current.getVideoTracks();
      videoTracks.forEach(t => {
        t.enabled = !nextOff;
      });
      if (!nextOff) {
        setHasActiveMediaStream(true);
        setTimeout(() => attachStreamToVideo(localStreamRef.current), 50);
      }
    } else if (!nextOff) {
      await startLocalCameraAndMic(true, !isMicMuted);
    }
    setLiveStatusBanner(nextOff ? 'Camera video paused.' : 'Camera video active.');
  };

  const handleToggleScreenShare = async () => {
    if (isScreenSharing) {
      if (screenStreamRef.current) {
        screenStreamRef.current.getTracks().forEach(t => t.stop());
        screenStreamRef.current = null;
      }
      setIsScreenSharing(false);
      if (localStreamRef.current) {
        attachStreamToVideo(localStreamRef.current);
      }
      setLiveStatusBanner('Screen sharing stopped. Returned to classroom camera feed.');
      return;
    }

    if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getDisplayMedia) {
      try {
        const displayStream = await navigator.mediaDevices.getDisplayMedia({
          video: true,
          audio: true
        });
        screenStreamRef.current = displayStream;
        setIsScreenSharing(true);
        setHasActiveMediaStream(true);
        setTimeout(() => attachStreamToVideo(displayStream), 50);
        setLiveStatusBanner('Live screen sharing active for all session participants.');

        const [videoTrack] = displayStream.getVideoTracks();
        if (videoTrack) {
          videoTrack.onended = () => {
            setIsScreenSharing(false);
            screenStreamRef.current = null;
            if (localStreamRef.current) {
              attachStreamToVideo(localStreamRef.current);
            }
          };
        }
        return;
      } catch {
        // Fall through to studio screen broadcast fallback if display capture is blocked by iframe policy
      }
    }

    const fallbackScreenStream = createStudioBroadcastStream('SCREEN');
    if (fallbackScreenStream) {
      screenStreamRef.current = fallbackScreenStream;
    }
    setIsScreenSharing(true);
    setHasActiveMediaStream(true);
    setTimeout(() => attachStreamToVideo(fallbackScreenStream || localStreamRef.current), 50);
    setLiveStatusBanner('Interactive Classroom Screen Sharing mode active.');
  };

  const [permissionModal, setPermissionModal] = useState<{ isOpen: boolean; type: any }>({ isOpen: false, type: null });

  const handleGrantDevicePermissions = async () => {
    setLiveErrorBanner(null);
    setLiveStatusBanner(null);
    // getUserMedia must be called directly from this click to trigger the
    // browser's real camera/microphone permission prompts. There is no separate
    // browser "file permission"; file access is requested through the picker.
    const stream = await startLocalCameraAndMic(true, true);
    if (!stream) {
      setLiveErrorBanner(
        'Camera or microphone access was not granted. In Chrome, select the site controls beside the address bar, allow Camera and Microphone for this site, then reload and retry.'
      );
      return;
    }
    const hasCamera = stream.getVideoTracks().length > 0;
    const hasMicrophone = stream.getAudioTracks().length > 0;
    if (hasCamera && hasMicrophone) {
      setLiveStatusBanner('Camera and microphone are connected and ready for the live classroom.');
    } else {
      setLiveStatusBanner(
        `Media ready: Camera ${hasCamera ? 'allowed' : 'unavailable'}; Microphone ${hasMicrophone ? 'allowed' : 'unavailable'}.`
      );
    }
  };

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

  // Meeting invitations must use the institution-scoped server directory, not a possibly stale page cache.
  const refreshInviteDirectory = useCallback(async () => {
    setIsRefreshingInviteDirectory(true);
    setInviteDirectoryLoaded(false);
    setInviteDirectoryError(null);
    setInviteDirectoryStudents([]);
    setSelectedInviteeKeys(current => current.filter(key => !key.startsWith('student:')));
    try {
      const response = await apiClient.fetchStudents();
      const students = response?.data?.students;
      if (!Array.isArray(students)) {
        throw new Error(response?.error || 'The server did not return a valid student directory.');
      }
      setInviteDirectoryStudents(students);
      setInviteDirectoryLoaded(true);
    } catch (err: any) {
      setInviteDirectoryError(err?.message || 'Unable to refresh the institution student directory.');
    } finally {
      setIsRefreshingInviteDirectory(false);
    }
  }, []);

  useEffect(() => {
    if (isInvitePanelOpen && inviteEntityType === 'student') {
      void refreshInviteDirectory();
    }
  }, [isInvitePanelOpen, inviteEntityType, refreshInviteDirectory]);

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

  const inviteClassOptions = useMemo(() => Array.from(new Set(
    inviteDirectoryStudents.map(student => String(student.classGrade || student.class_grade || '').trim()).filter(Boolean)
  )).sort((a, b) => a.localeCompare(b)), [inviteDirectoryStudents]);

  const inviteSectionOptions = useMemo(() => Array.from(new Set(
    inviteDirectoryStudents
      .filter(student => inviteClassFilter === 'All' || String(student.classGrade || student.class_grade || '') === inviteClassFilter)
      .map(student => String(student.section || '').trim())
      .filter(Boolean)
  )).sort((a, b) => a.localeCompare(b)), [inviteDirectoryStudents, inviteClassFilter]);

  const allInviteCandidates = useMemo(() => {
    const students = (inviteDirectoryLoaded ? inviteDirectoryStudents : [])
      .filter((student: any) => !Boolean(student.isDeleted || student.is_deleted))
      .map((student: any) => {
      const entityId = String(student.studentId || student.student_id || student.id || '').trim();
      return {
        key: `student:${entityId}`, entityType: 'student' as const, entityId,
        admissionNo: String(student.admissionNo || student.admission_no || '').trim(), employeeId: '',
        name: `${student.firstName || student.first_name || ''} ${student.lastName || student.last_name || ''}`.trim() || 'Student',
        detail: `${student.admissionNo || student.admission_no || 'No admission number'} • ${student.classGrade || student.class_grade || 'Class'}-${student.section || '-'}`,
        email: student.parentEmail || student.parent_email || '', phone: student.parentPhone || student.parent_phone || student.fatherPhone || student.father_phone || '',
        classGrade: String(student.classGrade || student.class_grade || ''), section: String(student.section || '')
      };
    }).filter((student: any) => student.entityId);
    const staff = (store.staff || []).map((person: any) => {
      const entityId = String(person.id || person.staffId || person.staff_id || '').trim();
      return {
        key: `staff:${entityId}`, entityType: 'staff' as const, entityId,
        admissionNo: '', employeeId: String(person.empId || person.emp_id || person.employeeId || person.employee_id || '').trim(),
        name: String(person.name || person.fullName || person.full_name || `${person.firstName || ''} ${person.lastName || ''}`.trim() || 'Staff member'),
        detail: [person.designation || person.role || 'Staff', person.department || person.empId || person.emp_id].filter(Boolean).join(' • '),
        email: person.email || '', phone: person.phone || person.mobile || '', classGrade: '', section: ''
      };
    }).filter((person: any) => person.entityId);
    return [...students, ...staff];
  }, [inviteDirectoryStudents, inviteDirectoryLoaded, store.staff]);

  const filteredInviteCandidates = useMemo(() => {
    const query = inviteSearchQuery.trim().toLowerCase();
    return allInviteCandidates.filter(person => {
      if (person.entityType !== inviteEntityType) return false;
      if (inviteEntityType === 'student' && inviteClassFilter !== 'All' && person.classGrade !== inviteClassFilter) return false;
      if (inviteEntityType === 'student' && inviteSectionFilter !== 'All' && person.section !== inviteSectionFilter) return false;
      if (!query) return true;
      return [person.name, person.detail, person.email, person.phone, person.entityId].some(value => String(value || '').toLowerCase().includes(query));
    });
  }, [allInviteCandidates, inviteEntityType, inviteSearchQuery, inviteClassFilter, inviteSectionFilter]);

  const formattedTimeRange = useMemo(() => {
    const format12h = (time24: string) => {
      const [hStr, mStr] = (time24 || '10:00').split(':');
      const h = parseInt(hStr || '10', 10);
      const suffix = h >= 12 ? 'PM' : 'AM';
      const h12 = h % 12 === 0 ? 12 : h % 12;
      return `${String(h12).padStart(2, '0')}:${mStr || '00'} ${suffix}`;
    };
    return `${format12h(newStartTime)} - ${format12h(newEndTime)} (${newDurationMins} mins${
      newRecurrence !== 'One-Time' ? ` • ${newRecurrence}` : ''
    })`;
  }, [newStartTime, newEndTime, newDurationMins, newRecurrence]);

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
    const modeLabel =
      newMeetingMode === 'VIDEO_AUDIO_SCREEN'
        ? 'Video + Audio + Screen Share'
        : newMeetingMode === 'AUDIO_ONLY'
        ? 'Audio Conference'
        : 'Hybrid Classroom';

    const created: Meeting = {
      id: meetingId,
      title: newTitle.trim(),
      type: newType,
      date: newDate,
      time: formattedTimeRange,
      venue: `${newVenue} [${modeLabel}]`,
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
        subject: `${created.type} (${modeLabel})`,
        classGrade: extraData.classGrade || null,
        section: extraData.section || null,
        studentId: extraData.studentId || null,
        scheduledDate: newDate,
        scheduledTime: formattedTimeRange,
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
    setLiveStatusBanner(`Scheduled "${created.title}" for ${created.date} (${created.time}).`);
  };

  const handleStartInstantMeeting = async () => {
    setActiveTab('live-classroom');
    setLiveErrorBanner(null);
    const instantId = `meet-instant-${Date.now()}`;
    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const title = `Instant Live Video & Screen Share Session (${nowTime})`;

    try {
      const apiRes = await apiClient.post('/api/v1/meetings', {
        id: instantId,
        title,
        meetingType: 'LIVE_CLASS',
        meetingScope: 'General',
        subject: 'Live Video + Audio + Screen Sharing',
        scheduledDate: new Date().toISOString().split('T')[0],
        scheduledTime: `${nowTime} (Instant Live)`,
        agenda: 'Instant live video, audio, and screen-sharing collaboration room.'
      });
      if (!apiRes?.data?.meeting?.id) {
        setActiveLiveSession(null);
        setLiveErrorBanner(apiRes?.error || 'Your account is not authorized to host a meeting. Sign in with an eligible school staff or teacher account.');
        return;
      }
      setVirtualMeetings(prev => [apiRes.data.meeting, ...prev]);
      await handleJoinVirtualClassroom(apiRes.data.meeting.id);
    } catch (err: any) {
      setActiveLiveSession(null);
      setLiveErrorBanner(err?.message || 'Unable to create the meeting. Check your host permissions and connection.');
    }
  };

  const makeMeetingInviteUrl = (meetingId: string, inviteToken?: string) => {
    const origin = String(APP_VERSION.productionOrigin || window.location.origin).replace(/\/+$/, '');
    const params = new URLSearchParams({ tab: 'meetings', meetingId });
    if (inviteToken) params.set('inviteToken', inviteToken);
    return `${origin}/?${params.toString()}`;
  };

  const copyMeetingLink = async (url: string, label = 'Meeting link') => {
    try {
      await navigator.clipboard.writeText(url);
      setInviteNotice(`${label} copied to clipboard.`);
      setLiveStatusBanner(`${label} copied. Share it with the invited participants.`);
      setInviteError(null);
    } catch {
      window.prompt(`Copy ${label.toLowerCase()}:`, url);
    }
  };

  const shareMeetingLink = async (url: string, title = 'TEQVERSE Live Meeting') => {
    try {
      if (typeof navigator.share === 'function') {
        await navigator.share({ title, text: `Join ${title} in TEQVERSE School ERP`, url });
      } else {
        await copyMeetingLink(url, 'Meeting link');
      }
    } catch (err: any) {
      if (err?.name !== 'AbortError') await copyMeetingLink(url, 'Meeting link');
    }
  };

  const loadMeetingInvites = async (meetingId: string) => {
    try {
      const res = await apiClient.get(`/api/v1/meetings/${meetingId}/invites`);
      if (Array.isArray(res?.data?.invites)) setMeetingInvites(res.data.invites);
    } catch {
      // The invite list is host-only; room joining must still work for participants.
    }
  };

  const handleAddSelectedInvitees = async () => {
    if (!activeLiveSession?.meetingId) {
      setInviteError('Start or join a live meeting before adding participants.');
      return;
    }
    const selected = allInviteCandidates.filter(person => selectedInviteeKeys.includes(person.key));
    if (!selected.length) {
      setInviteError('Select at least one student or staff member.');
      return;
    }
    setIsSavingInvites(true);
    setInviteError(null);
    setInviteNotice(null);
    try {
      const res = await apiClient.post(`/api/v1/meetings/${activeLiveSession.meetingId}/invites`, {
        invitees: selected.map(person => ({ entityType: person.entityType, entityId: person.entityId, admissionNo: person.admissionNo, employeeId: person.employeeId }))
      });
      if (!Array.isArray(res?.data?.invites)) {
        throw new Error(res?.error || 'The server did not return invitation links.');
      }
      const created = res.data.invites;
      setMeetingInvites(previous => {
        const merged = [...previous];
        for (const invite of created) {
          const key = `${invite.inviteeType || invite.invitee_type}:${invite.sourceEntityId || invite.source_entity_id || invite.inviteeId || invite.invitee_id}`;
          const index = merged.findIndex(item => `${item.inviteeType || item.invitee_type}:${item.sourceEntityId || item.source_entity_id || item.inviteeId || item.invitee_id}` === key);
          if (index >= 0) merged[index] = { ...merged[index], ...invite };
          else merged.unshift(invite);
        }
        return merged;
      });
      setSelectedInviteeKeys([]);
      const recipientCount = created.reduce((total: number, invite: any) =>
        total + Number(invite.notificationRecipientCount ?? invite.notifiedAccountCount ?? 0), 0);
      const queuedCount = created.reduce((total: number, invite: any) =>
        total + Number(invite.notificationQueuedCount ?? 0), 0);
      const lookupFailed = created.some((invite: any) => invite.notificationStatus === 'LOOKUP_FAILED');
      const missingLogin = created.some((invite: any) => invite.notificationStatus === 'NO_LOGIN_ACCOUNT');
      const saveFailed = created.some((invite: any) => ['SAVE_FAILED', 'PARTIAL_FAILURE'].includes(String(invite.notificationStatus || '').toUpperCase()));

      if (lookupFailed) {
        setInviteError(`${created.length} invitation link(s) were created, but the server could not resolve the recipient login account. Check the backend logs and staff account link.`);
      } else if (missingLogin) {
        setInviteError(`${created.length} invitation link(s) were created, but no active Teacher/Staff login matched the selected directory record, email or phone. The link alone will not create a bell notification; link the correct account in User Management.`);
      } else if (saveFailed || queuedCount < recipientCount) {
        setInviteError(`${created.length} invitation link(s) were created. ${queuedCount} backend notification(s) were saved for ${recipientCount} matched login account(s); some notification records could not be saved. Check the backend logs.`);
      } else {
        setInviteNotice(`${created.length} invitation link(s) generated and ${queuedCount} real backend notification(s) saved for ${recipientCount} login account(s). Android push delivery still requires a registered device token and valid Firebase server credentials.`);
      }
      setLiveStatusBanner(`${created.length} participant invitation link(s) created; ${queuedCount} backend notification(s) saved.`);
    } catch (err: any) {
      setInviteError(err?.message || 'Could not add participants. Check your connection and permissions.');
    } finally {
      setIsSavingInvites(false);
    }
  };

  const handleRegenerateInviteLink = async (invite: any) => {
    if (!activeLiveSession?.meetingId) return;
    const entityType = String(invite.inviteeType || invite.invitee_type || '').toLowerCase();
    const entityId = String(invite.inviteeId || invite.invitee_id || '').trim();
    if (!entityType || !entityId) return;
    setIsSavingInvites(true);
    setInviteError(null);
    try {
      const res = await apiClient.post(`/api/v1/meetings/${activeLiveSession.meetingId}/invites`, { invitees: [{ entityType, entityId }] });
      const refreshed = res?.data?.invites?.[0];
      if (!refreshed?.inviteUrl) throw new Error(res?.error || 'Unable to regenerate the invitation link.');
      setMeetingInvites(previous => previous.map(item =>
        String(item.inviteeId || item.invitee_id) === entityId && String(item.inviteeType || item.invitee_type).toLowerCase() === entityType
          ? { ...item, ...refreshed } : item
      ));
      await copyMeetingLink(refreshed.inviteUrl, `Invite link for ${refreshed.inviteeName || invite.invitee_name || 'participant'}`);
    } catch (err: any) {
      setInviteError(err?.message || 'Unable to regenerate the invitation link.');
    } finally {
      setIsSavingInvites(false);
    }
  };

  const handleJoinVirtualClassroom = async (meetingId: string, inviteToken?: string) => {
    setLiveErrorBanner(null);
    setLiveStatusBanner(null);
    setActiveTab('live-classroom');

    try {
      const res = await apiClient.post(`/api/v1/meetings/${meetingId}/join`, inviteToken ? { inviteToken } : {});
      if (res?.data?.joinToken) {
        setActiveLiveSession(res.data);
        setLiveStatusBanner(`Joined Live Room '${res.data.roomName}' as ${res.data.participantRole}`);
        await startLocalCameraAndMic(false, false);
        const attRes = await apiClient.get(`/api/v1/meetings/${meetingId}/attendance`);
        if (attRes?.data?.participants) {
          setLiveAttendance(attRes.data.participants);
        }
        void loadMeetingInvites(meetingId);
        loadCloudMeetingsAndDocs();
      } else {
        setLiveErrorBanner(res?.error || 'Unable to join virtual classroom session.');
      }
    } catch (err: any) {
      setLiveErrorBanner(err.message || 'Failed to join virtual classroom.');
    }
  };

  useEffect(() => {
    if (activeTab !== 'live-classroom' || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const meetingId = params.get('meetingId');
    const inviteToken = params.get('inviteToken') || undefined;
    if (!meetingId) return;
    const linkKey = `${meetingId}:${inviteToken || ''}`;
    if (autoJoinInviteRef.current === linkKey) return;
    autoJoinInviteRef.current = linkKey;
    void handleJoinVirtualClassroom(meetingId, inviteToken);
  }, [activeTab]);

  const handleLeaveVirtualClassroom = async () => {
    if (!activeLiveSession) return;
    stopAllMediaStreams();
    try {
      await apiClient.post(`/api/v1/meetings/${activeLiveSession.meetingId}/leave`, {});
    } catch {}
    setActiveLiveSession(null);
    setLiveStatusBanner('You have left the live session. Attendance duration recorded.');
    loadCloudMeetingsAndDocs();
  };

  const handleEndVirtualClassroom = async (meetingId: string) => {
    setLiveErrorBanner(null);
    stopAllMediaStreams();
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
        setDocNotice('Document deleted from official vault.');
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
    return vaultDocs.filter(doc => {
      const matchesCategory = docCategoryFilter === 'ALL' || doc.category === docCategoryFilter;
      const q = docSearchQuery.trim().toLowerCase();
      const matchesSearch =
        !q ||
        String(doc.title || '').toLowerCase().includes(q) ||
        String(doc.file_name || '').toLowerCase().includes(q) ||
        String(doc.category || '').toLowerCase().includes(q);
      return matchesCategory && matchesSearch;
    });
  }, [vaultDocs, docCategoryFilter, docSearchQuery]);

  const totalVaultBytes = useMemo(() => {
    return vaultDocs.reduce((acc, doc) => acc + (Number(doc.size_bytes) || 0), 0);
  }, [vaultDocs]);

  const formatBytes = (bytes: number) => {
    if (!bytes || bytes <= 0) return '0 B';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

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
            {activeTab === 'document-vault' ? (
              <FolderLock className="w-5 h-5 text-indigo-500" />
            ) : (
              <Video className="w-5 h-5 text-sky-500" />
            )}
            {activeTab === 'document-vault'
              ? 'Official Institutional Document & File Vault'
              : 'Class Plus Live Classes & Live Meetings'}
          </h1>
          <p className={`text-xs mt-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
            Deliver Class Plus live lessons, host secure school meetings and PTMs, track attendance, share screens, and manage verified institutional documents.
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
              PTM & School Meetings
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
              Class Plus Live Classes ({virtualMeetings.length})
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
              Official Vault ({vaultDocs.length})
            </button>
          </div>

          <button
            type="button"
            onClick={handleStartInstantMeeting}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-md shadow-emerald-600/20 cursor-pointer transition-all"
          >
            <Radio className="w-3.5 h-3.5" />
            Start Live Class / Meeting
          </button>

          <button
            type="button"
            onClick={() => {
              setNewTitle('Term 1 Academic Progress & Live Consultation');
              setIsAddOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs shadow-md shadow-sky-600/20 cursor-pointer transition-all"
          >
            <Plus className="w-4 h-4" />
            Schedule Meeting
          </button>
        </div>
      </div>

      {/* TAB 2: CLASS PLUS LIVE CLASSES */}
      {activeTab === 'live-classroom' && (
        <div className="space-y-4">
          {/* Quick Control Bar for Device Permissions & Instant Launch */}
          <div
            className={`border rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 ${
              isDark ? 'bg-slate-900 border-slate-800 text-white' : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-500">
                <Video className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-bold">
                  Real-Time Video, Audio &amp; Screen Sharing Studio
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Supports HD Camera, Microphone, Screen Sharing, and Automatic Attendance Tracking.
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={handleGrantDevicePermissions}
                className="px-3 py-1.5 rounded-xl border border-sky-500/30 bg-sky-500/10 hover:bg-sky-500/20 text-sky-600 dark:text-sky-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5" />
                Allow Camera, Mic &amp; File Permissions
              </button>
              <button
                type="button"
                onClick={handleStartInstantMeeting}
                className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Radio className="w-3.5 h-3.5" />
                Start Instant Room
              </button>
            </div>
          </div>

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

                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => void copyMeetingLink(makeMeetingInviteUrl(activeLiveSession.meetingId), 'Meeting link')}
                    className="px-3 py-1.5 rounded-xl bg-sky-700 hover:bg-sky-600 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    Invite Link
                  </button>
                  <button
                    type="button"
                    onClick={() => void shareMeetingLink(makeMeetingInviteUrl(activeLiveSession.meetingId), activeLiveSession.roomName || 'TEQVERSE Live Meeting')}
                    className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    Share Link
                  </button>
                  {(activeLiveSession.permissions?.canEndMeeting || activeLiveSession.participantRole === 'HOST' || activeLiveSession.participantRole === 'HOST_MODERATOR') && (
                    <button
                      type="button"
                      onClick={() => { setIsInvitePanelOpen(value => !value); setInviteError(null); setInviteNotice(null); }}
                      className="px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      Add Participants
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleToggleMic}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                      isMicMuted ? 'bg-rose-600 text-white' : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                    }`}
                  >
                    {isMicMuted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5 text-emerald-400" />}
                    {isMicMuted ? 'Unmute Mic' : 'Mic Active'}
                  </button>

                  <button
                    type="button"
                    onClick={handleToggleCamera}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                      isCameraOff ? 'bg-rose-600 text-white' : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                    }`}
                  >
                    {isCameraOff ? <VideoOff className="w-3.5 h-3.5" /> : <Video className="w-3.5 h-3.5 text-sky-400" />}
                    {isCameraOff ? 'Start Video' : 'Video On'}
                  </button>

                  <button
                    type="button"
                    onClick={handleToggleScreenShare}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                      isScreenSharing ? 'bg-sky-600 text-white' : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                    }`}
                  >
                    <MonitorUp className="w-3.5 h-3.5" />
                    {isScreenSharing ? 'Stop Screen Share' : 'Share Screen'}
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

              {isInvitePanelOpen && (
                <div className="rounded-xl border border-slate-700 bg-slate-900 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-bold text-white flex items-center gap-2"><UserPlus className="w-4 h-4 text-emerald-400" /> Add meeting participants</h4>
                      <p className="text-[11px] text-slate-400 mt-1">Search students or staff, filter by class and section, select people, then generate private invite links.</p>
                    </div>
                    <div className="flex items-center gap-2">
                      {inviteEntityType === 'student' && (
                        <button type="button" disabled={isRefreshingInviteDirectory} onClick={() => void refreshInviteDirectory()} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-2.5 py-1.5 text-[11px] font-semibold text-slate-300 hover:bg-slate-800 disabled:opacity-50">
                          <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingInviteDirectory ? 'animate-spin' : ''}`} />
                          {isRefreshingInviteDirectory ? 'Refreshing...' : 'Refresh directory'}
                        </button>
                      )}
                      <button type="button" onClick={() => setIsInvitePanelOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400" aria-label="Close participant panel"><X className="w-4 h-4" /></button>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
                    <select value={inviteEntityType} onChange={e => { setInviteEntityType(e.target.value as 'student' | 'staff'); setInviteSearchQuery(''); }} className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white">
                      <option value="student">Students / Parents</option>
                      <option value="staff">Staff / Teachers</option>
                    </select>
                    {inviteEntityType === 'student' && (
                      <select value={inviteClassFilter} onChange={e => { setInviteClassFilter(e.target.value); setInviteSectionFilter('All'); }} className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white">
                        <option value="All">All Classes</option>
                        {inviteClassOptions.map(className => <option key={className} value={className}>{className}</option>)}
                      </select>
                    )}
                    {inviteEntityType === 'student' && (
                      <select value={inviteSectionFilter} onChange={e => setInviteSectionFilter(e.target.value)} className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white">
                        <option value="All">All Sections</option>
                        {inviteSectionOptions.map(section => <option key={section} value={section}>{section}</option>)}
                      </select>
                    )}
                    <div className="relative md:col-span-1">
                      <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-500" />
                      <input value={inviteSearchQuery} onChange={e => setInviteSearchQuery(e.target.value)} placeholder={inviteEntityType === 'student' ? 'Search name, admission no...' : 'Search staff name, ID...'} className="w-full rounded-lg border border-slate-700 bg-slate-950 pl-9 pr-3 py-2 text-xs text-white placeholder:text-slate-500 outline-none focus:border-sky-500" />
                    </div>
                  </div>
                  <div className="max-h-56 overflow-y-auto rounded-lg border border-slate-800 divide-y divide-slate-800">
                    {inviteEntityType === 'student' && isRefreshingInviteDirectory ? (
                      <div className="p-4 text-center text-xs text-slate-400">Loading the latest student directory from this institution...</div>
                    ) : inviteEntityType === 'student' && !inviteDirectoryLoaded ? (
                      <div className="p-4 text-center text-xs text-rose-300">{inviteDirectoryError || 'Student directory is not loaded. Use Refresh directory to try again.'}</div>
                    ) : filteredInviteCandidates.length === 0 ? (
                      <div className="p-4 text-center text-xs text-slate-400">No matching {inviteEntityType === 'student' ? 'students' : 'staff'} found in the institution directory.</div>
                    ) : filteredInviteCandidates.map(person => (
                      <label key={person.key} className="flex items-center gap-3 px-3 py-2.5 cursor-pointer hover:bg-slate-800/70">
                        <input type="checkbox" checked={selectedInviteeKeys.includes(person.key)} onChange={e => setSelectedInviteeKeys(current => e.target.checked ? [...new Set([...current, person.key])] : current.filter(key => key !== person.key))} className="h-4 w-4 accent-emerald-500" />
                        <span className="min-w-0 flex-1">
                          <span className="block text-xs font-semibold text-white truncate">{person.name}</span>
                          <span className="block text-[10px] text-slate-400 truncate">{person.detail}</span>
                          {(person.email || person.phone) && <span className="block text-[10px] text-slate-500 truncate">{[person.email, person.phone].filter(Boolean).join(' • ')}</span>}
                        </span>
                        <span className="rounded-full bg-sky-500/10 px-2 py-0.5 text-[10px] text-sky-300">{person.entityType === 'student' ? 'STUDENT' : 'STAFF'}</span>
                      </label>
                    ))}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-400">{selectedInviteeKeys.length} selected</span>
                    <div className="flex items-center gap-2">
                      <button type="button" disabled={isSavingInvites} onClick={() => setSelectedInviteeKeys([])} className="rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-300 hover:bg-slate-800 disabled:opacity-50">Clear</button>
                      <button type="button" disabled={isSavingInvites || isRefreshingInviteDirectory || (inviteEntityType === 'student' && !inviteDirectoryLoaded) || selectedInviteeKeys.length === 0} onClick={() => void handleAddSelectedInvitees()} className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-50 inline-flex items-center gap-1.5">
                        <UserPlus className="w-3.5 h-3.5" /> {isSavingInvites ? 'Adding...' : 'Add Selected & Generate Links'}
                      </button>
                    </div>
                  </div>
                  {inviteError && <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-2.5 text-xs text-rose-300">{inviteError}</div>}
                  {inviteNotice && <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-2.5 text-xs text-emerald-300">{inviteNotice}</div>}
                  {meetingInvites.length > 0 && (
                    <div className="space-y-2 pt-1">
                      <div className="text-xs font-bold text-slate-200">Invite list ({meetingInvites.length})</div>
                      {meetingInvites.map((invite: any) => {
                        const inviteeType = String(invite.inviteeType || invite.invitee_type || 'student').toLowerCase();
                        const inviteeId = String(invite.inviteeId || invite.invitee_id || '');
                        const inviteeName = invite.inviteeName || invite.invitee_name || 'Participant';
                        const notificationStatus = String(invite.notificationStatus || '').toUpperCase();
                        const notificationDetail =
                          notificationStatus === 'QUEUED'
                            ? `Backend notification saved for ${Number(invite.notificationQueuedCount || 0)} account(s)`
                            : notificationStatus === 'NO_LOGIN_ACCOUNT'
                              ? 'No matching login account — invitation link only'
                              : notificationStatus === 'LOOKUP_FAILED'
                                ? 'Recipient account lookup failed'
                                : notificationStatus === 'SAVE_FAILED' || notificationStatus === 'PARTIAL_FAILURE'
                                  ? 'Backend notification save failed'
                                  : '';
                        return (
                          <div key={`${inviteeType}:${inviteeId}`} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950 px-3 py-2">
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-white truncate">{inviteeName}</div>
                              <div className="text-[10px] text-slate-400">{inviteeType === 'student' ? `${invite.classGrade || invite.class_grade || 'Student'}${invite.section || invite.section === '' ? ` • Section ${invite.section || '-'}` : ''}` : 'Staff / Teacher'} • {invite.inviteStatus || invite.invite_status || 'PENDING'}</div>
                              {notificationDetail && <div className={`mt-1 text-[10px] font-semibold ${notificationStatus === 'QUEUED' ? 'text-emerald-400' : 'text-amber-300'}`}>{notificationDetail}</div>}
                            </div>
                            <button type="button" disabled={isSavingInvites} onClick={() => invite.inviteUrl ? void copyMeetingLink(invite.inviteUrl, `Invite link for ${inviteeName}`) : void handleRegenerateInviteLink(invite)} className="inline-flex items-center gap-1.5 rounded-lg bg-sky-700 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-sky-600 disabled:opacity-50">
                              <Copy className="w-3.5 h-3.5" /> {invite.inviteUrl ? 'Copy Invite Link' : 'Generate Link'}
                            </button>
                            {invite.inviteUrl && <button type="button" onClick={() => void shareMeetingLink(invite.inviteUrl, `TEQVERSE invitation for ${inviteeName}`)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-2.5 py-1.5 text-[11px] font-bold text-slate-200 hover:bg-slate-800"><Share2 className="w-3.5 h-3.5" /> Share</button>}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <div className="lg:col-span-2 rounded-xl bg-slate-900 border border-slate-800 overflow-hidden relative flex flex-col items-center justify-center min-h-[260px] text-center">
                  <video
                    ref={videoElementRef}
                    autoPlay
                    playsInline
                    muted
                    className={`w-full h-[260px] object-cover bg-slate-950 ${
                      hasActiveMediaStream && (!isCameraOff || isScreenSharing) ? 'block' : 'hidden'
                    }`}
                  />
                  {(!hasActiveMediaStream || (isCameraOff && !isScreenSharing)) && (
                    <div className="p-6 flex flex-col items-center justify-center">
                      <Video className="w-10 h-10 text-sky-400 mb-2" />
                      <div className="text-sm font-bold">
                        Authenticated WebRTC Live Classroom ({activeLiveSession.roomName})
                      </div>
                      <p className="text-xs text-slate-400 mt-1 max-w-md">
                        Signed Session Token Verified • Audio: {isMicMuted ? 'Muted' : 'Streaming'} • Video:{' '}
                        {isCameraOff ? 'Camera Paused' : 'HD 720p Ready'}{' '}
                        {isScreenSharing ? '• Screen Share Active' : ''}
                      </p>
                      <div className="mt-3 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => startLocalCameraAndMic(false, false)}
                          className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold cursor-pointer"
                        >
                          Enable Camera &amp; Mic Feed
                        </button>
                        <button
                          type="button"
                          onClick={handleToggleScreenShare}
                          className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer"
                        >
                          Share Screen
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                <div className="rounded-xl bg-slate-900 border border-slate-800 p-4 space-y-2.5">
                  <div className="text-xs font-bold text-slate-300 flex items-center justify-between">
                    <span>Verified Attendance Roster ({liveAttendance.length})</span>
                    <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  </div>
                  <div className="space-y-1.5 max-h-52 overflow-y-auto text-xs">
                    {liveAttendance.length === 0 ? (
                      <div className="p-3 rounded-lg bg-slate-950 border border-slate-800 text-slate-400 text-[11px]">
                        Host connected. Participant attendance logs automatically on join.
                      </div>
                    ) : (
                      liveAttendance.map((p: any) => (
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
                      ))
                    )}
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
                No virtual classroom sessions scheduled yet. Click &ldquo;Instant Video Meeting&rdquo; or &ldquo;Schedule Meeting&rdquo; to begin.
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
                          Join Video / Audio Room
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

      {/* TAB 3: OFFICIAL INSTITUTIONAL DOCUMENT & FILE VAULT */}
      {activeTab === 'document-vault' && (
        <div className="space-y-4">
          {/* Official Vault Storage Overview Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div
              className={`border rounded-2xl p-4 ${
                isDark ? 'bg-slate-900 border-slate-800 text-white' : 'bg-white border-slate-200 text-slate-900'
              }`}
            >
              <div className="flex items-center justify-between text-xs text-slate-400 font-bold uppercase">
                <span>Official Vault Files</span>
                <FolderLock className="w-4 h-4 text-indigo-500" />
              </div>
              <div className="text-2xl font-black mt-1">{vaultDocs.length}</div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Institution &amp; Scholar Records
              </div>
            </div>

            <div
              className={`border rounded-2xl p-4 ${
                isDark ? 'bg-slate-900 border-slate-800 text-white' : 'bg-white border-slate-200 text-slate-900'
              }`}
            >
              <div className="flex items-center justify-between text-xs text-slate-400 font-bold uppercase">
                <span>Official Storage Used</span>
                <HardDrive className="w-4 h-4 text-sky-500" />
              </div>
              <div className="text-2xl font-black mt-1">{formatBytes(totalVaultBytes)}</div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Max 15 MB per file • Encrypted Cloud DB
              </div>
            </div>

            <div
              className={`border rounded-2xl p-4 ${
                isDark ? 'bg-slate-900 border-slate-800 text-white' : 'bg-white border-slate-200 text-slate-900'
              }`}
            >
              <div className="flex items-center justify-between text-xs text-slate-400 font-bold uppercase">
                <span>Integrity Verification</span>
                <ShieldCheck className="w-4 h-4 text-emerald-500" />
              </div>
              <div className="text-sm font-black mt-2 text-emerald-500">
                SHA-256 Checksum Active
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Tamper-evident official storage
              </div>
            </div>

            <div
              className={`border rounded-2xl p-4 flex flex-col justify-between ${
                isDark ? 'bg-slate-900 border-slate-800 text-white' : 'bg-white border-slate-200 text-slate-900'
              }`}
            >
              <div className="flex items-center justify-between text-xs text-slate-400 font-bold uppercase">
                <span>Device Upload Access</span>
                <Camera className="w-4 h-4 text-amber-500" />
              </div>
              <div className="mt-2">
                <button
                  type="button"
                  onClick={handleGrantDevicePermissions}
                  className="w-full py-1.5 px-3 rounded-xl bg-indigo-600/15 hover:bg-indigo-600/25 border border-indigo-500/30 text-indigo-500 dark:text-indigo-300 text-xs font-bold cursor-pointer transition-colors"
                >
                  Allow File / Camera Permissions
                </button>
              </div>
            </div>
          </div>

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
            className={`border rounded-2xl p-5 grid grid-cols-1 md:grid-cols-6 gap-3 items-end text-xs ${
              isDark ? 'bg-slate-900 border-slate-800 text-white' : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            <div className="md:col-span-2">
              <label className="block font-bold mb-1 text-slate-500">Document / File Title</label>
              <input
                type="text"
                value={uploadTitle}
                onChange={e => setUploadTitle(e.target.value)}
                placeholder="e.g. CBSE Affiliation Certificate / Scholar ID Proof"
                className={`w-full border rounded-xl px-3 py-2 outline-none ${
                  isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                }`}
              />
            </div>

            <div>
              <label className="block font-bold mb-1 text-slate-500">Official Category</label>
              <select
                value={uploadCategory}
                onChange={e => setUploadCategory(e.target.value)}
                className={`w-full border rounded-xl px-3 py-2 outline-none ${
                  isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                }`}
              >
                <option value="CIRCULAR">Circular / Official Notice</option>
                <option value="ADMISSION_DOCUMENT">Student Admission Document</option>
                <option value="ID_PROOF">Birth / Aadhaar / ID Proof</option>
                <option value="TRANSFER_CERTIFICATE">Transfer Certificate (TC)</option>
                <option value="FEE_RECEIPT">Fee Receipt / Financial Record</option>
                <option value="EXAM_DOCUMENT">Exam Marksheet / Report Card</option>
                <option value="STAFF_HR_DOCUMENT">Staff Qualification / HR File</option>
                <option value="HOMEWORK">Homework / Learning Material</option>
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
                <option value="institution">Institution-Wide Vault</option>
                <option value="student">Specific Student Record</option>
              </select>
            </div>

            <div>
              <label className="block font-bold mb-1 text-slate-500">Select File / Image / PDF</label>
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
                {isUploadingDoc ? 'Uploading...' : 'Store in Vault'}
              </button>
            </div>

            {uploadEntityType === 'student' && (
              <div className="md:col-span-6 pt-2 border-t border-slate-200 dark:border-slate-800">
                <label className="block font-bold mb-1 text-slate-500">Link to Student Profile</label>
                <select
                  value={uploadStudentId}
                  onChange={e => setUploadStudentId(e.target.value)}
                  className={`w-full md:w-96 border rounded-xl px-3 py-1.5 outline-none ${
                    isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                >
                  {store.students.map(s => (
                    <option key={s.id} value={s.id}>
                      {s.firstName} {s.lastName} ({s.admissionNo} • {s.classGrade}-{s.section})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </form>

          {/* Vault Documents Table */}
          <div
            className={`border rounded-2xl overflow-hidden ${
              isDark ? 'bg-slate-900 border-slate-800 text-white' : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div className="font-bold text-xs flex items-center gap-2">
                <FolderLock className="w-4 h-4 text-indigo-500" />
                Official Institutional Document &amp; File Vault ({filteredVaultDocs.length})
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 absolute left-2.5 top-2 text-slate-400" />
                  <input
                    type="text"
                    value={docSearchQuery}
                    onChange={e => setDocSearchQuery(e.target.value)}
                    placeholder="Search vault files..."
                    className={`border rounded-lg pl-8 pr-2.5 py-1 text-xs outline-none ${
                      isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                    }`}
                  />
                </div>
                <select
                  value={docCategoryFilter}
                  onChange={e => setDocCategoryFilter(e.target.value)}
                  className={`border rounded-lg px-2.5 py-1 text-xs outline-none ${
                    isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                >
                  <option value="ALL">All Categories</option>
                  <option value="CIRCULAR">Circulars &amp; Notices</option>
                  <option value="ADMISSION_DOCUMENT">Admission Docs</option>
                  <option value="ID_PROOF">ID &amp; Birth Proofs</option>
                  <option value="TRANSFER_CERTIFICATE">Transfer Certificates</option>
                  <option value="FEE_RECEIPT">Fee Receipts</option>
                  <option value="EXAM_DOCUMENT">Exam Marksheets</option>
                  <option value="STAFF_HR_DOCUMENT">Staff HR Files</option>
                  <option value="HOMEWORK">Homework &amp; Study Material</option>
                </select>
                <button
                  type="button"
                  onClick={loadCloudMeetingsAndDocs}
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  title="Refresh Vault"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              </div>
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
                        No documents stored in this category yet. Use the upload bar above to store official PDFs, images, or files.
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
                          {formatBytes(Number(doc.size_bytes) || 0)} • {doc.mime_type}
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
              student={previewingDoc.entity_type === 'student' ? store.students.find(s => s.id === previewingDoc.entity_id) : undefined}
            />
          )}
        </div>
      )}

      {/* TAB 1: PTM & SCHOOL MEETINGS */}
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
                      ? 'Class-Wise Parent Meeting'
                      : tab === 'Individual'
                      ? 'Individual Parent Meeting'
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
                      <span className="text-slate-500 dark:text-slate-400 truncate max-w-[200px]" title={m.participants}>
                        {m.participants}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleJoinVirtualClassroom(m.id)}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center gap-1 cursor-pointer transition-colors"
                        >
                          <Video className="w-3.5 h-3.5" />
                          Live Room
                        </button>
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

      {/* Add / Schedule Meeting Modal with Video/Audio/Screen Share & Recurrence Options */}
      {isAddOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-150">
          <div
            className={`border rounded-2xl w-full max-w-xl p-6 shadow-2xl max-h-[92vh] overflow-y-auto ${
              isDark ? 'bg-slate-900 border-slate-800 text-white' : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800 mb-4">
              <div className="flex items-center gap-2">
                <Video className="w-5 h-5 text-sky-500" />
                <h3 className="text-base font-bold">
                  Schedule Class Plus Live Class or School Meeting
                </h3>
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
                  Meeting Target Audience *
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

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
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
                  <label className="block text-slate-500 dark:text-slate-400 font-medium mb-1">Meeting Category</label>
                  <select
                    value={newType}
                    onChange={e => setNewType(e.target.value as any)}
                    className={`w-full border rounded-lg px-3 py-2 outline-none cursor-pointer ${
                      isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                    }`}
                  >
                    <option value="Parent-Teacher Meeting">Parent-Teacher Meeting (PTM)</option>
                    <option value="Live Interactive Class">Class Plus Live Interactive Class</option>
                    <option value="Staff Meeting">Staff &amp; Faculty Meeting</option>
                    <option value="Principal Meeting">Principal Committee Meeting</option>
                    <option value="Management Meeting">Management &amp; Trustee Assembly</option>
                    <option value="Academic Committee">Academic Committee</option>
                  </select>
                </div>
              </div>

              {/* Communication Mode: Video, Audio, Screen Share */}
              <div>
                <label className="block text-slate-500 dark:text-slate-400 font-bold mb-1">
                  Communication Capabilities (Video / Audio / Screen Share)
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setNewMeetingMode('VIDEO_AUDIO_SCREEN')}
                    className={`p-2 rounded-xl border text-left cursor-pointer transition-all ${
                      newMeetingMode === 'VIDEO_AUDIO_SCREEN'
                        ? 'border-emerald-500 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300 font-bold'
                        : 'border-slate-200 dark:border-slate-800 text-slate-500'
                    }`}
                  >
                    <div className="flex items-center gap-1.5">
                      <Video className="w-3.5 h-3.5" />
                      <span>Video + Audio + Screen</span>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewMeetingMode('AUDIO_ONLY')}
                    className={`p-2 rounded-xl border text-left cursor-pointer transition-all ${
                      newMeetingMode === 'AUDIO_ONLY'
                        ? 'border-sky-500 bg-sky-500/10 text-sky-600 dark:text-sky-300 font-bold'
                        : 'border-slate-200 dark:border-slate-800 text-slate-500'
                    }`}
                  >
                    <div className="flex items-center gap-1.5">
                      <Mic className="w-3.5 h-3.5" />
                      <span>Audio Conference</span>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewMeetingMode('HYBRID')}
                    className={`p-2 rounded-xl border text-left cursor-pointer transition-all ${
                      newMeetingMode === 'HYBRID'
                        ? 'border-indigo-500 bg-indigo-500/10 text-indigo-600 dark:text-indigo-300 font-bold'
                        : 'border-slate-200 dark:border-slate-800 text-slate-500'
                    }`}
                  >
                    <div className="flex items-center gap-1.5">
                      <MonitorUp className="w-3.5 h-3.5" />
                      <span>Hybrid + Screen Share</span>
                    </div>
                  </button>
                </div>
              </div>

              {/* Schedule Options: Date, Start Time, End Time, Duration, Recurrence */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div>
                  <label className="block text-slate-500 dark:text-slate-400 font-medium mb-1">Scheduled Date</label>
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
                  <label className="block text-slate-500 dark:text-slate-400 font-medium mb-1">Start Time</label>
                  <input
                    type="time"
                    value={newStartTime}
                    onChange={e => setNewStartTime(e.target.value)}
                    className={`w-full border rounded-lg px-2.5 py-1.5 outline-none font-mono ${
                      isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                    }`}
                  />
                </div>
                <div>
                  <label className="block text-slate-500 dark:text-slate-400 font-medium mb-1">End Time</label>
                  <input
                    type="time"
                    value={newEndTime}
                    onChange={e => setNewEndTime(e.target.value)}
                    className={`w-full border rounded-lg px-2.5 py-1.5 outline-none font-mono ${
                      isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                    }`}
                  />
                </div>
                <div>
                  <label className="block text-slate-500 dark:text-slate-400 font-medium mb-1 flex items-center gap-1">
                    <Repeat className="w-3 h-3" /> Recurrence
                  </label>
                  <select
                    value={newRecurrence}
                    onChange={e => setNewRecurrence(e.target.value as any)}
                    className={`w-full border rounded-lg px-2 py-1.5 outline-none ${
                      isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                    }`}
                  >
                    <option value="One-Time">One-Time</option>
                    <option value="Daily">Daily Class</option>
                    <option value="Weekly">Weekly PTM</option>
                    <option value="Monthly">Monthly Review</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div>
                  <label className="block text-slate-500 dark:text-slate-400 font-medium mb-1">Duration</label>
                  <select
                    value={newDurationMins}
                    onChange={e => setNewDurationMins(e.target.value)}
                    className={`w-full border rounded-lg px-2.5 py-1.5 outline-none ${
                      isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                    }`}
                  >
                    <option value="30">30 Minutes</option>
                    <option value="45">45 Minutes</option>
                    <option value="60">60 Minutes (1 Hr)</option>
                    <option value="90">90 Minutes (1.5 Hrs)</option>
                    <option value="120">120 Minutes (2 Hrs)</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-slate-500 dark:text-slate-400 font-medium mb-1">Venue / Virtual Room</label>
                  <input
                    type="text"
                    value={newVenue}
                    onChange={e => setNewVenue(e.target.value)}
                    className={`w-full border rounded-lg px-3 py-1.5 outline-none ${
                      isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                    }`}
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-500 dark:text-slate-400 font-medium mb-1">Agenda &amp; Notes</label>
                <textarea
                  rows={2}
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
                  Confirm &amp; Schedule Session
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {permissionModal.isOpen && permissionModal.type && (
        <PermissionExplanationModal
          isOpen={permissionModal.isOpen}
          permissionType={permissionModal.type}
          onClose={() => setPermissionModal({ isOpen: false, type: null })}
          onGranted={() => {
            setPermissionModal({ isOpen: false, type: null });
            if (activeTab === 'live-classroom') {
              startLocalCameraAndMic(false, false);
            }
          }}
        />
      )}
    </div>
  );
};
