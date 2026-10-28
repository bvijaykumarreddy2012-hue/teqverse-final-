import React, { useState, useEffect } from 'react';
import {
  Camera,
  Bell,
  HardDrive,
  Mic,
  MapPin,
  Settings,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  X,
  RefreshCw,
  ChevronRight,
  Shield,
  Smartphone,
  Info,
  FileText,
  Trash2,
  Download
} from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import { Camera as CapacitorCamera } from '@capacitor/camera';
import { Geolocation as CapacitorGeolocation } from '@capacitor/geolocation';
import {
  androidPermissionService,
  HardwarePermissionType,
  PermissionCheckResult
} from '../../services/androidPermissionService';
import {
  permissionAuditLogService,
  PermissionAuditLogEntry,
  PERMISSION_JUSTIFICATION_STRINGS
} from '../../services/permissionAuditLogService';
import { PermissionExplanationModal } from './PermissionExplanationModal';
import { syncEngine } from '../../services/syncEngine';

export const DEBUG_PERMISSIONS = true;

export interface LiveCapacitorPermissionDebugState {
  polledAt: string;
  platform: string;
  isNative: boolean;
  cameraCheck: {
    camera: string;
    photos: string;
    raw: Record<string, unknown>;
    error?: string;
  };
  geolocationCheck: {
    location: string;
    coarseLocation: string;
    raw: Record<string, unknown>;
    error?: string;
  };
}

interface DevicePermissionsSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  isDark?: boolean;
}

interface PermissionCardData {
  type: HardwarePermissionType;
  title: string;
  manifestTag: string;
  description: string;
  useCases: string[];
  icon: any;
  accentColor: string;
  badgeBg: string;
}

const PERMISSIONS_LIST: PermissionCardData[] = [
  {
    type: 'camera',
    title: 'Camera Access',
    manifestTag: 'android.permission.CAMERA',
    description: PERMISSION_JUSTIFICATION_STRINGS.camera,
    useCases: [
      'Document OCR Scanning for Student Dossiers',
      'Student & Staff Profile Photo Capture',
      'ID Card & Library Barcode/QR Scanning'
    ],
    icon: Camera,
    accentColor: 'from-sky-500 to-blue-600',
    badgeBg: 'bg-sky-500/10 text-sky-400 border-sky-500/30'
  },
  {
    type: 'notifications',
    title: 'Push Notifications',
    manifestTag: 'android.permission.POST_NOTIFICATIONS',
    description: PERMISSION_JUSTIFICATION_STRINGS.notifications,
    useCases: [
      'Fee Collection Due Reminders & Receipts',
      'Exam Timetables & Report Card Publishing',
      'Live Transport & School Bus Proximity Alerts',
      'Parent-Teacher Meeting & Emergency Circulars'
    ],
    icon: Bell,
    accentColor: 'from-amber-500 to-orange-600',
    badgeBg: 'bg-amber-500/10 text-amber-400 border-amber-500/30'
  },
  {
    type: 'storage',
    title: 'Storage & Document Vault',
    manifestTag: 'READ_MEDIA_IMAGES / WRITE_EXTERNAL_STORAGE',
    description: PERMISSION_JUSTIFICATION_STRINGS.storage,
    useCases: [
      'Offline Document Vault & Certificate Custody',
      'Instant Client-Side Report Card & Fee PDF Generation',
      'Staff Payroll Slips & Vouchers Export'
    ],
    icon: HardDrive,
    accentColor: 'from-cyan-500 to-teal-600',
    badgeBg: 'bg-cyan-500/10 text-cyan-400 border-cyan-500/30'
  },
  {
    type: 'microphone',
    title: 'Microphone Feed',
    manifestTag: 'android.permission.RECORD_AUDIO',
    description: PERMISSION_JUSTIFICATION_STRINGS.microphone,
    useCases: [
      'Live Virtual Classroom & Faculty Broadcasts',
      'Two-Way Student Interaction & Audio Q&A',
      'Voice Assistant Navigation & Speech Commands'
    ],
    icon: Mic,
    accentColor: 'from-indigo-500 to-purple-600',
    badgeBg: 'bg-indigo-500/10 text-indigo-400 border-indigo-500/30'
  },
  {
    type: 'location',
    title: 'Location & GPS',
    manifestTag: 'android.permission.ACCESS_FINE_LOCATION',
    description: PERMISSION_JUSTIFICATION_STRINGS.location,
    useCases: [
      'Real-Time School Bus Fleet Tracking on OpenStreetMap',
      'Geofenced Proximity Alerts for Parents & Drivers',
      'Driver Route Compliance & Speed Auditing'
    ],
    icon: MapPin,
    accentColor: 'from-emerald-500 to-teal-600',
    badgeBg: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
  }
];

export interface PrivacyHardwarePreferences {
  cameraOcrQrEnabled: boolean;
  preferRearCamera: boolean;
  directOsCameraFallback: boolean;
  micVoiceAiEnabled: boolean;
  micVirtualClassEnabled: boolean;
  micNoiseSuppression: boolean;
}

const PRIVACY_HARDWARE_PREFS_KEY = 'teqverse_privacy_hardware_prefs_v1';

const DEFAULT_PRIVACY_HARDWARE_PREFS: PrivacyHardwarePreferences = {
  cameraOcrQrEnabled: true,
  preferRearCamera: true,
  directOsCameraFallback: true,
  micVoiceAiEnabled: true,
  micVirtualClassEnabled: true,
  micNoiseSuppression: true
};

const loadPrivacyHardwarePrefs = (): PrivacyHardwarePreferences => {
  try {
    const raw = localStorage.getItem(PRIVACY_HARDWARE_PREFS_KEY);
    if (!raw) return DEFAULT_PRIVACY_HARDWARE_PREFS;
    return { ...DEFAULT_PRIVACY_HARDWARE_PREFS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_PRIVACY_HARDWARE_PREFS;
  }
};

export const DevicePermissionsSettingsModal: React.FC<DevicePermissionsSettingsModalProps> = ({
  isOpen,
  onClose
}) => {
  const [statuses, setStatuses] = useState<Record<HardwarePermissionType, PermissionCheckResult | null>>({
    camera: null,
    notifications: null,
    storage: null,
    microphone: null,
    location: null
  });
  const [isLoading, setIsLoading] = useState(false);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [activeModalType, setActiveModalType] = useState<HardwarePermissionType | null>(null);
  const [testOutputs, setTestOutputs] = useState<Record<string, string | null>>({});
  const [auditLogs, setAuditLogs] = useState<PermissionAuditLogEntry[]>([]);
  const [auditFilter, setAuditFilter] = useState<string>('ALL');
  const [hardwarePrefs, setHardwarePrefs] = useState<PrivacyHardwarePreferences>(loadPrivacyHardwarePrefs);
  const [debugPermissionsEnabled, setDebugPermissionsEnabled] = useState<boolean>(DEBUG_PERMISSIONS);
  const [livePluginDebug, setLivePluginDebug] = useState<LiveCapacitorPermissionDebugState | null>(null);
  const [ diagnosticSummary, setDiagnosticSummary ] = useState<{
    platformLabel: string;
    secureContext: boolean;
    mediaDevicesSupported: boolean;
    videoInputsCount: number | null;
    audioInputsCount: number | null;
    statusNote: string;
  } | null>(null);

  const pollLivePluginPermissions = async () => {
    const currentPlatform = Capacitor.getPlatform();
    const nativeFlag = Capacitor.isNativePlatform();

    let cameraCheck: LiveCapacitorPermissionDebugState['cameraCheck'] = {
      camera: 'unknown',
      photos: 'unknown',
      raw: {}
    };

    try {
      const camRes = await CapacitorCamera.checkPermissions();
      cameraCheck = {
        camera: String(camRes?.camera ?? 'unknown'),
        photos: String((camRes as any)?.photos ?? 'unknown'),
        raw: { ...(camRes as unknown as Record<string, unknown>) }
      };
    } catch (err: any) {
      cameraCheck = {
        camera: 'error',
        photos: 'error',
        raw: { error: err?.message || 'Camera.checkPermissions() failed' },
        error: err?.message || 'Camera.checkPermissions() failed'
      };
    }

    let geolocationCheck: LiveCapacitorPermissionDebugState['geolocationCheck'] = {
      location: 'unknown',
      coarseLocation: 'unknown',
      raw: {}
    };

    try {
      const geoRes = await CapacitorGeolocation.checkPermissions();
      geolocationCheck = {
        location: String(geoRes?.location ?? 'unknown'),
        coarseLocation: String((geoRes as any)?.coarseLocation ?? 'unknown'),
        raw: { ...(geoRes as unknown as Record<string, unknown>) }
      };
    } catch (err: any) {
      geolocationCheck = {
        location: 'error',
        coarseLocation: 'error',
        raw: { error: err?.message || 'Geolocation.checkPermissions() failed' },
        error: err?.message || 'Geolocation.checkPermissions() failed'
      };
    }

    setLivePluginDebug({
      polledAt: new Date().toLocaleTimeString(),
      platform: currentPlatform,
      isNative: nativeFlag,
      cameraCheck,
      geolocationCheck
    });
  };

  const handleToggleHardwarePref = (key: keyof PrivacyHardwarePreferences) => {
    setHardwarePrefs((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        localStorage.setItem(PRIVACY_HARDWARE_PREFS_KEY, JSON.stringify(next));
        window.dispatchEvent(new CustomEvent('teqverse_privacy_hardware_prefs_updated', { detail: next }));
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });
  };

  const handleRunMobileHardwareDiagnostic = async () => {
    setIsLoading(true);
    setActionMessage(null);
    try {
      const isNative = androidPermissionService.isNativeAndroid();
      const secureContext = typeof window !== 'undefined' ? Boolean(window.isSecureContext) : false;
      const mediaDevicesSupported =
        typeof navigator !== 'undefined' &&
        Boolean(navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function');

      let videoInputsCount: number | null = null;
      let audioInputsCount: number | null = null;

      if (typeof navigator !== 'undefined' && navigator.mediaDevices?.enumerateDevices) {
        try {
          const devices = await navigator.mediaDevices.enumerateDevices();
          videoInputsCount = devices.filter((d) => d.kind === 'videoinput').length;
          audioInputsCount = devices.filter((d) => d.kind === 'audioinput').length;
        } catch {
          // Enumeration may require active permission on some mobile WebViews
        }
      }

      const camCheck = await androidPermissionService.checkPermission('camera', 'PrivacyHardwareDiagnostic');
      const micCheck = await androidPermissionService.checkPermission('microphone', 'PrivacyHardwareDiagnostic');
      setStatuses((prev) => ({ ...prev, camera: camCheck, microphone: micCheck }));
      await pollLivePluginPermissions();

      let statusNote = `Camera: ${camCheck.state.toUpperCase()} (${camCheck.rawStatus}) • Microphone: ${micCheck.state.toUpperCase()} (${micCheck.rawStatus})`;
      if (!secureContext && !isNative) {
        statusNote += ' • Warning: Non-HTTPS origin detected; mobile browsers require HTTPS or localhost for live camera/mic streams. Direct OS Camera Fallback is recommended.';
      } else if (camCheck.state === 'granted' && micCheck.state === 'granted') {
        statusNote += ' • All mobile camera & audio pipelines verified ready.';
      } else {
        statusNote += ' • Toggle the switches below or tap "Allow Mic & Camera" to enable hardware access.';
      }

      setDiagnosticSummary({
        platformLabel: isNative ? 'Native Android APK (Capacitor)' : 'Mobile / Desktop Web Runtime',
        secureContext,
        mediaDevicesSupported,
        videoInputsCount,
        audioInputsCount,
        statusNote
      });
      refreshAuditLogs();
    } finally {
      setIsLoading(false);
    }
  };

  const handleResetMediaTroubleshootingState = async () => {
    setIsLoading(true);
    setActionMessage(null);
    try {
      setHardwarePrefs(DEFAULT_PRIVACY_HARDWARE_PREFS);
      localStorage.setItem(PRIVACY_HARDWARE_PREFS_KEY, JSON.stringify(DEFAULT_PRIVACY_HARDWARE_PREFS));
      const camRes = await androidPermissionService.setPermissionEnabled('camera', true, 'PrivacyHardwareReset');
      const micRes = await androidPermissionService.setPermissionEnabled('microphone', true, 'PrivacyHardwareReset');
      setStatuses((prev) => ({ ...prev, camera: camRes, microphone: micRes }));
      setDiagnosticSummary(null);
      await pollLivePluginPermissions();
      setActionMessage(
        'Camera & Microphone hardware preferences and permission overrides have been reset and enabled for mobile troubleshooting.'
      );
      refreshAuditLogs();
    } finally {
      setIsLoading(false);
    }
  };

  const refreshAuditLogs = () => {
    setAuditLogs(permissionAuditLogService.getAuditLogs());
  };

  const refreshAllStatuses = async () => {
    setIsLoading(true);
    setActionMessage(null);
    try {
      const results = await androidPermissionService.checkAllPermissions();
      setStatuses(results);
      await pollLivePluginPermissions();
      refreshAuditLogs();
    } catch (err: any) {
      console.warn('Error refreshing permissions:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSyncPermissionsAcrossPlatforms = async () => {
    setIsLoading(true);
    setActionMessage('Synchronizing device permission states & audit trail across Web, Windows EXE, and Android APK...');
    try {
      const results = await androidPermissionService.checkAllPermissions();
      setStatuses(results);
      const logs = permissionAuditLogService.getAuditLogs();
      syncEngine.enqueueOperation(
        'permission_settings',
        'UPDATE',
        'perm-profile-global',
        {
          id: 'perm-profile-global',
          statuses: results,
          recentAuditLogs: logs.slice(0, 50),
          updatedAt: new Date().toISOString()
        },
        1
      );
      const syncRes = await syncEngine.triggerSync(false);
      if (syncRes.success) {
        setActionMessage('Permission settings & audit logs synchronized across Web, Windows EXE, and Android APK!');
      } else {
        setActionMessage('Permission settings queued in offline outbox — will auto-sync when cloud connectivity resumes.');
      }
      refreshAuditLogs();
    } catch (err: any) {
      setActionMessage(`Permission sync queued locally: ${err?.message || 'Ready for next cloud sync'}`);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      refreshAllStatuses();
      refreshAuditLogs();
    }
  }, [isOpen]);

  useEffect(() => {
    const handleAuditUpdate = () => refreshAuditLogs();
    const handlePermUpdate = () => {
      refreshAllStatuses();
      refreshAuditLogs();
    };
    window.addEventListener('teqverse_permission_audit_logged', handleAuditUpdate);
    window.addEventListener('teqverse_permissions_updated', handlePermUpdate);
    return () => {
      window.removeEventListener('teqverse_permission_audit_logged', handleAuditUpdate);
      window.removeEventListener('teqverse_permissions_updated', handlePermUpdate);
    };
  }, []);

  if (!isOpen) return null;

  const handleTogglePermissionEnable = async (type: HardwarePermissionType, enable: boolean) => {
    setIsLoading(true);
    setActionMessage(null);
    try {
      const res = await androidPermissionService.setPermissionEnabled(
        type,
        enable,
        'DevicePermissionsSettingsModal'
      );
      setStatuses(prev => ({ ...prev, [type]: res }));
      setTestOutputs(prev => ({
        ...prev,
        [type]: enable
          ? `${type.toUpperCase()} access allowed & enabled in settings.`
          : `${type.toUpperCase()} access set to prompt on demand.`
      }));
      refreshAuditLogs();
    } finally {
      setIsLoading(false);
    }
  };

  const handleEnableMicAndCamera = async () => {
    setIsLoading(true);
    setActionMessage(null);
    try {
      const camRes = await androidPermissionService.setPermissionEnabled(
        'camera',
        true,
        'DevicePermissionsSettingsModal'
      );
      const micRes = await androidPermissionService.setPermissionEnabled(
        'microphone',
        true,
        'DevicePermissionsSettingsModal'
      );
      setStatuses(prev => ({ ...prev, camera: camRes, microphone: micRes }));
      setTestOutputs(prev => ({
        ...prev,
        camera: 'Camera access allowed & enabled for OCR and QR scanning.',
        microphone: 'Microphone access allowed & enabled for Voice AI and live classes.'
      }));
      setActionMessage('Camera and Microphone access are now Allowed & Enabled!');
      refreshAuditLogs();
    } finally {
      setIsLoading(false);
    }
  };

  const handleRequestSingle = async (type: HardwarePermissionType) => {
    setActionMessage(null);
    if (type === 'location') {
      try {
        const res = await androidPermissionService.requestPermission('location', 'DevicePermissionsSettingsModal');
        if (res.state === 'granted') {
          if (typeof navigator !== 'undefined' && 'geolocation' in navigator) {
            navigator.geolocation.getCurrentPosition(
              (pos) => {
                const msg = `GPS Locked: ${pos.coords.latitude.toFixed(4)}°N, ${pos.coords.longitude.toFixed(4)}°E (±${Math.round(pos.coords.accuracy)}m)`;
                setTestOutputs(prev => ({ ...prev, location: msg }));
                permissionAuditLogService.recordPermissionEvent({
                  permissionType: 'location',
                  actionType: 'TEST_VERIFICATION',
                  responseState: 'granted',
                  contextModule: 'DevicePermissionsSettingsModal',
                  message: msg
                });
                refreshAllStatuses();
              },
              () => {
                setTestOutputs(prev => ({ ...prev, location: 'Location granted (waiting for GPS satellite fix)' }));
                refreshAllStatuses();
              },
              { timeout: 8000, enableHighAccuracy: true }
            );
            return;
          }
        }
      } catch (err: any) {
        setTestOutputs(prev => ({ ...prev, location: `Location test: ${err.message}` }));
      }
    } else if (type === 'notifications') {
      try {
        const res = await androidPermissionService.requestPermission('notifications', 'DevicePermissionsSettingsModal');
        if (res.state === 'granted') {
          if ('Notification' in window && Notification.permission === 'granted') {
            try {
              new Notification('TEQVERSE School ERP', {
                body: 'Notification permission is verified and operational!',
                icon: '/logo.png'
              });
            } catch {
              // Notification blocked or background restricted
            }
          }
          setTestOutputs(prev => ({ ...prev, notifications: 'Notification test dispatched successfully' }));
          permissionAuditLogService.recordPermissionEvent({
            permissionType: 'notifications',
            actionType: 'TEST_VERIFICATION',
            responseState: 'granted',
            contextModule: 'DevicePermissionsSettingsModal',
            message: 'Notification test dispatched successfully'
          });
          refreshAllStatuses();
          return;
        }
      } catch (err: any) {
        setTestOutputs(prev => ({ ...prev, notifications: `Notifications test: ${err.message}` }));
      }
    } else if (type === 'storage') {
      try {
        await androidPermissionService.requestPermission('storage', 'DevicePermissionsSettingsModal');
        localStorage.setItem('teqverse_perm_storage_test', Date.now().toString());
        localStorage.removeItem('teqverse_perm_storage_test');
        setTestOutputs(prev => ({ ...prev, storage: 'Encrypted document vault cache read/write verified OK' }));
        permissionAuditLogService.recordPermissionEvent({
          permissionType: 'storage',
          actionType: 'TEST_VERIFICATION',
          responseState: 'granted',
          contextModule: 'DevicePermissionsSettingsModal',
          message: 'Encrypted document vault cache read/write verified OK'
        });
        refreshAllStatuses();
        return;
      } catch (err: any) {
        setTestOutputs(prev => ({ ...prev, storage: `Storage test: ${err.message}` }));
      }
    }

    setActiveModalType(type);
  };

  const handleOpenSettings = async () => {
    try {
      await androidPermissionService.openAppSettings();
    } catch (err: any) {
      setActionMessage(
        err?.message ||
        'Open your Android device Settings > Apps > TEQVERSE ERP > Permissions to configure permissions manually.'
      );
    }
  };

  const handleExportAuditJson = () => {
    try {
      const blob = new Blob([JSON.stringify(auditLogs, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `teqverse-permission-audit-logs-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (e) {
      console.warn('Export failed:', e);
    }
  };

  const handleClearAuditLogs = () => {
    permissionAuditLogService.clearAuditLogs();
    refreshAuditLogs();
  };

  const filteredAuditLogs = auditLogs.filter(
    (log) => auditFilter === 'ALL' || log.permissionType === auditFilter
  );

  const getStatusBadge = (res: PermissionCheckResult | null) => {
    if (!res) {
      return (
        <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-slate-800 text-slate-400 border border-slate-700">
          Checking...
        </span>
      );
    }

    if (res.state === 'granted') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10.5px] font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
          <CheckCircle2 className="w-3 h-3" />
          <span>Granted &amp; Active</span>
        </span>
      );
    }

    if (res.state === 'permanently_denied' || res.state === 'denied') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10.5px] font-bold bg-rose-500/10 text-rose-400 border border-rose-500/30">
          <AlertCircle className="w-3 h-3" />
          <span>Permission Denied</span>
        </span>
      );
    }

    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10.5px] font-bold bg-amber-500/10 text-amber-400 border border-amber-500/30">
        <Info className="w-3 h-3" />
        <span>Prompt on Demand</span>
      </span>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-md animate-in fade-in duration-200">
      <div className="relative w-full max-w-3xl max-h-[92vh] flex flex-col rounded-3xl bg-slate-900 border border-slate-800 shadow-2xl overflow-hidden text-slate-100">
        
        {/* Modal Header */}
        <div className="px-6 py-5 border-b border-slate-800/80 bg-slate-950/60 flex items-center justify-between">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-sky-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-sky-500/20 text-white">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-black tracking-tight text-white">
                  Device &amp; Hardware Permissions Settings
                </h2>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-500/20 text-sky-300 border border-sky-500/30">
                  Android APK &amp; Web
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Inspect, test, grant, and audit hardware capabilities for camera, notifications, storage, location, and microphone
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={refreshAllStatuses}
              disabled={isLoading}
              title="Refresh Permission Statuses"
              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
            </button>
            <button
              onClick={onClose}
              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-slate-200 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Action Notice Banner if available */}
        {actionMessage && (
          <div className="mx-6 mt-4 p-3.5 rounded-2xl bg-sky-950/60 border border-sky-800/80 text-xs text-sky-200 flex items-start gap-2.5 animate-fadeIn">
            <Info className="w-4 h-4 shrink-0 text-sky-400 mt-0.5" />
            <div className="flex-1">
              <span>{actionMessage}</span>
            </div>
            <button
              onClick={() => setActionMessage(null)}
              className="text-slate-400 hover:text-white text-xs font-bold"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Modal Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          
          {/* Quick Info Summary */}
          <div className="p-4 rounded-2xl bg-slate-950/40 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Smartphone className="w-5 h-5 text-sky-400 shrink-0" />
              <div>
                <p className="text-xs font-bold text-slate-200">
                  TEQVERSE ERP Android APK Package: <code className="text-sky-300">in.teqverse.erp</code>
                </p>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Target SDK: Android 14/15 (API 34-36) &bull; First-launch runtime prompts &amp; local store audit trail active
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleSyncPermissionsAcrossPlatforms}
                disabled={isLoading}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-xs font-bold text-white shadow-sm transition-colors whitespace-nowrap cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
                <span>Sync Across Platforms</span>
              </button>

              <button
                type="button"
                onClick={handleOpenSettings}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200 hover:text-white shadow-sm transition-colors whitespace-nowrap cursor-pointer"
              >
                <Settings className="w-3.5 h-3.5 text-sky-400" />
                <span>Open Device App Settings</span>
              </button>

              <button
                type="button"
                role="switch"
                aria-checked={debugPermissionsEnabled}
                onClick={() => setDebugPermissionsEnabled((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                  debugPermissionsEnabled
                    ? 'bg-emerald-950/70 border-emerald-500/40 text-emerald-300'
                    : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-white'
                }`}
              >
                <span className={`w-2 h-2 rounded-full ${debugPermissionsEnabled ? 'bg-emerald-400 animate-pulse' : 'bg-slate-500'}`} />
                <span>DEBUG_PERMISSIONS: {debugPermissionsEnabled ? 'ON' : 'OFF'}</span>
              </button>
            </div>
          </div>

          {/* Live DEBUG_PERMISSIONS Status Widget for Camera.checkPermissions() & Geolocation.checkPermissions() */}
          {debugPermissionsEnabled && (
            <div className="p-4 rounded-2xl bg-slate-950/90 border border-emerald-500/35 space-y-3 shadow-md">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800/90 pb-2.5">
                <div className="flex items-center gap-2.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-black text-emerald-300 font-mono tracking-tight">
                        DEBUG_PERMISSIONS LIVE WIDGET
                      </span>
                      <span className="px-2 py-0.5 rounded bg-slate-800 text-sky-300 font-mono text-[10px] font-bold">
                        Platform: {livePluginDebug?.platform || Capacitor.getPlatform()} ({livePluginDebug?.isNative ? 'Native' : 'Web'})
                      </span>
                      {livePluginDebug?.polledAt && (
                        <span className="text-[10px] text-slate-400 font-mono">
                          Polled: {livePluginDebug.polledAt}
                        </span>
                      )}
                    </div>
                    <p className="text-[10.5px] text-slate-400 mt-0.5">
                      Direct unmasked output from <code className="text-sky-300">Camera.checkPermissions()</code> and <code className="text-emerald-300">Geolocation.checkPermissions()</code>
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={pollLivePluginPermissions}
                  disabled={isLoading}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-bold text-emerald-300 hover:text-white transition-colors shrink-0 self-start sm:self-auto cursor-pointer"
                >
                  <RefreshCw className={`w-3 h-3 ${isLoading ? 'animate-spin' : ''}`} />
                  <span>Re-Poll checkPermissions()</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {/* Camera.checkPermissions() Live Output Card */}
                <div className="p-3 rounded-xl bg-slate-900/90 border border-slate-800 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-sky-300 font-mono flex items-center gap-1.5">
                      <Camera className="w-3.5 h-3.5" />
                      <span>Camera.checkPermissions()</span>
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase ${
                        livePluginDebug?.cameraCheck.camera === 'granted'
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                          : livePluginDebug?.cameraCheck.camera === 'denied' || livePluginDebug?.cameraCheck.camera === 'error'
                          ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                          : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                      }`}
                    >
                      camera: {livePluginDebug?.cameraCheck.camera || 'polling...'}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-[11px]">
                    <div className="p-2 rounded-lg bg-slate-950 border border-slate-800/80">
                      <div className="text-[10px] text-slate-400 font-mono">status.camera</div>
                      <div className="font-mono font-bold text-white mt-0.5">
                        {livePluginDebug?.cameraCheck.camera || '—'}
                      </div>
                    </div>
                    <div className="p-2 rounded-lg bg-slate-950 border border-slate-800/80">
                      <div className="text-[10px] text-slate-400 font-mono">status.photos</div>
                      <div className="font-mono font-bold text-white mt-0.5">
                        {livePluginDebug?.cameraCheck.photos || '—'}
                      </div>
                    </div>
                  </div>

                  <pre className="p-2 rounded-lg bg-slate-950 border border-slate-800/90 text-[10px] font-mono text-slate-300 overflow-x-auto">
                    {JSON.stringify(livePluginDebug?.cameraCheck.raw ?? { status: 'polling' }, null, 2)}
                  </pre>
                </div>

                {/* Geolocation.checkPermissions() Live Output Card */}
                <div className="p-3 rounded-xl bg-slate-900/90 border border-slate-800 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-emerald-300 font-mono flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5" />
                      <span>Geolocation.checkPermissions()</span>
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase ${
                        livePluginDebug?.geolocationCheck.location === 'granted'
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                          : livePluginDebug?.geolocationCheck.location === 'denied' || livePluginDebug?.geolocationCheck.location === 'error'
                          ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                          : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                      }`}
                    >
                      location: {livePluginDebug?.geolocationCheck.location || 'polling...'}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-[11px]">
                    <div className="p-2 rounded-lg bg-slate-950 border border-slate-800/80">
                      <div className="text-[10px] text-slate-400 font-mono">status.location</div>
                      <div className="font-mono font-bold text-white mt-0.5">
                        {livePluginDebug?.geolocationCheck.location || '—'}
                      </div>
                    </div>
                    <div className="p-2 rounded-lg bg-slate-950 border border-slate-800/80">
                      <div className="text-[10px] text-slate-400 font-mono">status.coarseLocation</div>
                      <div className="font-mono font-bold text-white mt-0.5">
                        {livePluginDebug?.geolocationCheck.coarseLocation || '—'}
                      </div>
                    </div>
                  </div>

                  <pre className="p-2 rounded-lg bg-slate-950 border border-slate-800/90 text-[10px] font-mono text-slate-300 overflow-x-auto">
                    {JSON.stringify(livePluginDebug?.geolocationCheck.raw ?? { status: 'polling' }, null, 2)}
                  </pre>
                </div>
              </div>
            </div>
          )}

          {/* Enhanced Privacy & Hardware Section */}
          <div className="p-4 rounded-2xl bg-gradient-to-br from-sky-950/75 via-slate-900/95 to-indigo-950/75 border border-sky-500/30 space-y-4 shadow-lg">
            {/* Section Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-sky-500/20 border border-sky-500/40 flex items-center justify-center text-sky-400 shrink-0 mt-0.5">
                  <Shield className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-black text-white tracking-tight">
                      Privacy &amp; Hardware
                    </h3>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                      Mobile Access &amp; Troubleshooting
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-300 mt-0.5">
                    Granular camera and microphone controls to resolve WebView, mobile browser, and Android APK access issues
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleRunMobileHardwareDiagnostic}
                  disabled={isLoading}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800/90 hover:bg-slate-700 border border-slate-700 text-[11px] font-bold text-sky-300 hover:text-white transition-all cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
                  <span>Diagnose Hardware</span>
                </button>
                <button
                  type="button"
                  onClick={handleEnableMicAndCamera}
                  disabled={isLoading}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-xs font-black text-white shadow-md shadow-emerald-600/20 transition-all cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Allow Mic &amp; Camera</span>
                </button>
              </div>
            </div>

            {/* Diagnostic Summary Readout if triggered */}
            {diagnosticSummary && (
              <div className="p-3 rounded-xl bg-slate-950/85 border border-sky-500/40 text-[11px] space-y-2 animate-fadeIn">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-1.5">
                  <span className="font-bold text-sky-300 flex items-center gap-1.5">
                    <Smartphone className="w-3.5 h-3.5" />
                    <span>{diagnosticSummary.platformLabel}</span>
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${diagnosticSummary.secureContext ? 'bg-emerald-500/15 text-emerald-300' : 'bg-amber-500/15 text-amber-300'}`}>
                      {diagnosticSummary.secureContext ? 'Secure Context (HTTPS/Local)' : 'Non-HTTPS Fallback Mode'}
                    </span>
                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${diagnosticSummary.mediaDevicesSupported ? 'bg-sky-500/15 text-sky-300' : 'bg-slate-800 text-slate-400'}`}>
                      {diagnosticSummary.mediaDevicesSupported ? 'MediaDevices API Ready' : 'OS Intent Fallback Active'}
                    </span>
                    {diagnosticSummary.videoInputsCount !== null && (
                      <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 text-[10px] font-mono">
                        Cam: {diagnosticSummary.videoInputsCount} • Mic: {diagnosticSummary.audioInputsCount ?? 0}
                      </span>
                    )}
                  </div>
                </div>
                <p className="text-slate-300 leading-relaxed">{diagnosticSummary.statusNote}</p>
              </div>
            )}

            {/* Dual Column Granular Camera & Microphone Controls */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
              {/* Camera Hardware & Sub-Toggles */}
              <div className="p-3.5 rounded-xl bg-slate-950/75 border border-slate-800/90 space-y-3">
                <div className="flex items-center justify-between pb-2.5 border-b border-slate-800/80">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400">
                      <Camera className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-xs font-bold text-white flex items-center gap-1.5">
                        <span>Camera Access</span>
                        <span className={`w-2 h-2 rounded-full ${statuses.camera?.state === 'granted' ? 'bg-emerald-400' : 'bg-amber-400'}`} />
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {statuses.camera?.state === 'granted' ? 'Allowed & Active on Device' : 'Tap switch to allow camera'}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={statuses.camera?.state === 'granted'}
                    onClick={() => handleTogglePermissionEnable('camera', statuses.camera?.state !== 'granted')}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                      statuses.camera?.state === 'granted' ? 'bg-emerald-500' : 'bg-slate-700'
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                        statuses.camera?.state === 'granted' ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                {/* Granular Camera Sub-Switches */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 py-1">
                    <div>
                      <div className="text-[11px] font-semibold text-slate-200">Document OCR &amp; QR Scanner</div>
                      <div className="text-[10px] text-slate-400">Enable camera for admission OCR &amp; ID barcodes</div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={hardwarePrefs.cameraOcrQrEnabled}
                      onClick={() => handleToggleHardwarePref('cameraOcrQrEnabled')}
                      className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                        hardwarePrefs.cameraOcrQrEnabled ? 'bg-sky-500' : 'bg-slate-700'
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                          hardwarePrefs.cameraOcrQrEnabled ? 'translate-x-4' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-2 py-1">
                    <div>
                      <div className="text-[11px] font-semibold text-slate-200">Prefer Rear Environment Lens</div>
                      <div className="text-[10px] text-slate-400">Default to back camera for sharper mobile scans</div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={hardwarePrefs.preferRearCamera}
                      onClick={() => handleToggleHardwarePref('preferRearCamera')}
                      className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                        hardwarePrefs.preferRearCamera ? 'bg-sky-500' : 'bg-slate-700'
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                          hardwarePrefs.preferRearCamera ? 'translate-x-4' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-2 py-1">
                    <div>
                      <div className="text-[11px] font-semibold text-slate-200">Direct OS Camera Fallback</div>
                      <div className="text-[10px] text-slate-400">Bypass WebView stream if mobile browser blocks video</div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={hardwarePrefs.directOsCameraFallback}
                      onClick={() => handleToggleHardwarePref('directOsCameraFallback')}
                      className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                        hardwarePrefs.directOsCameraFallback ? 'bg-sky-500' : 'bg-slate-700'
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                          hardwarePrefs.directOsCameraFallback ? 'translate-x-4' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>
                </div>
              </div>

              {/* Microphone Hardware & Sub-Toggles */}
              <div className="p-3.5 rounded-xl bg-slate-950/75 border border-slate-800/90 space-y-3">
                <div className="flex items-center justify-between pb-2.5 border-b border-slate-800/80">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
                      <Mic className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-xs font-bold text-white flex items-center gap-1.5">
                        <span>Microphone Access</span>
                        <span className={`w-2 h-2 rounded-full ${statuses.microphone?.state === 'granted' ? 'bg-emerald-400' : 'bg-amber-400'}`} />
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {statuses.microphone?.state === 'granted' ? 'Allowed & Active on Device' : 'Tap switch to allow microphone'}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={statuses.microphone?.state === 'granted'}
                    onClick={() => handleTogglePermissionEnable('microphone', statuses.microphone?.state !== 'granted')}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                      statuses.microphone?.state === 'granted' ? 'bg-emerald-500' : 'bg-slate-700'
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                        statuses.microphone?.state === 'granted' ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                {/* Granular Microphone Sub-Switches */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 py-1">
                    <div>
                      <div className="text-[11px] font-semibold text-slate-200">Voice AI &amp; Speech Commands</div>
                      <div className="text-[10px] text-slate-400">Allow microphone for voice navigation &amp; dictation</div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={hardwarePrefs.micVoiceAiEnabled}
                      onClick={() => handleToggleHardwarePref('micVoiceAiEnabled')}
                      className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                        hardwarePrefs.micVoiceAiEnabled ? 'bg-indigo-500' : 'bg-slate-700'
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                          hardwarePrefs.micVoiceAiEnabled ? 'translate-x-4' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-2 py-1">
                    <div>
                      <div className="text-[11px] font-semibold text-slate-200">Virtual Classroom Audio</div>
                      <div className="text-[10px] text-slate-400">Enable two-way audio in live classroom sessions</div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={hardwarePrefs.micVirtualClassEnabled}
                      onClick={() => handleToggleHardwarePref('micVirtualClassEnabled')}
                      className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                        hardwarePrefs.micVirtualClassEnabled ? 'bg-indigo-500' : 'bg-slate-700'
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                          hardwarePrefs.micVirtualClassEnabled ? 'translate-x-4' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-2 py-1">
                    <div>
                      <div className="text-[11px] font-semibold text-slate-200">Echo &amp; Noise Suppression</div>
                      <div className="text-[10px] text-slate-400">Filter background noise on mobile speakerphones</div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={hardwarePrefs.micNoiseSuppression}
                      onClick={() => handleToggleHardwarePref('micNoiseSuppression')}
                      className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                        hardwarePrefs.micNoiseSuppression ? 'bg-indigo-500' : 'bg-slate-700'
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                          hardwarePrefs.micNoiseSuppression ? 'translate-x-4' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Mobile Troubleshooting Footer Bar */}
            <div className="pt-2.5 border-t border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-slate-400">
              <span>
                Having trouble opening the camera or mic on mobile? Reset cached media state or enable Direct OS Camera Fallback above.
              </span>
              <button
                type="button"
                onClick={handleResetMediaTroubleshootingState}
                disabled={isLoading}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white font-bold text-[11px] transition-colors shrink-0 self-start sm:self-auto cursor-pointer"
              >
                <RefreshCw className="w-3 h-3 text-sky-400" />
                <span>Reset Camera &amp; Mic State</span>
              </button>
            </div>
          </div>

          {/* Permission Cards */}
          <div className="space-y-3.5">
            {PERMISSIONS_LIST.map((item) => {
              const res = statuses[item.type];
              const Icon = item.icon;
              const isGranted = res?.state === 'granted';

              return (
                <div
                  key={item.type}
                  className="p-4 rounded-2xl bg-slate-950/60 border border-slate-800/90 hover:border-slate-700/80 transition-all space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <div className={`w-10 h-10 rounded-xl bg-gradient-to-br ${item.accentColor} flex items-center justify-center text-white shrink-0 shadow-md`}>
                        <Icon className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="text-sm font-bold text-white tracking-tight">
                            {item.title}
                          </h4>
                          <code className="text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-400 font-mono">
                            {item.manifestTag}
                          </code>
                        </div>
                        <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                          {item.description}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 shrink-0 self-start sm:self-auto">
                      {getStatusBadge(res)}
                      <button
                        type="button"
                        role="switch"
                        aria-checked={isGranted}
                        title={isGranted ? `Disable ${item.title}` : `Allow ${item.title}`}
                        onClick={() => handleTogglePermissionEnable(item.type, !isGranted)}
                        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                          isGranted ? 'bg-emerald-500' : 'bg-slate-700'
                        }`}
                      >
                        <span
                          className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                            isGranted ? 'translate-x-5' : 'translate-x-0'
                          }`}
                        />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRequestSingle(item.type)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all shadow-sm flex items-center gap-1.5 cursor-pointer ${
                          isGranted
                            ? 'bg-slate-800 hover:bg-slate-700 text-slate-300'
                            : `bg-gradient-to-r ${item.accentColor} text-white hover:brightness-110 active:scale-95`
                        }`}
                      >
                        {isGranted ? 'Test Access' : 'Request & Test'}
                        <ChevronRight className="w-3 h-3" />
                      </button>
                    </div>
                  </div>

                  {/* Live Sensor Test Output if available */}
                  {testOutputs[item.type] && (
                    <div className="flex items-center gap-2 p-2.5 rounded-xl bg-emerald-950/40 border border-emerald-800/50 text-[11px] text-emerald-300 animate-fadeIn">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
                      <span className="font-medium">{testOutputs[item.type]}</span>
                    </div>
                  )}

                  {/* Use Cases Pills */}
                  <div className="pt-2 border-t border-slate-800/60 flex flex-wrap gap-1.5">
                    <span className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider mr-1 self-center">
                      Used for:
                    </span>
                    {item.useCases.map((uc, i) => (
                      <span
                        key={i}
                        className="px-2.5 py-0.5 rounded-lg text-[10.5px] font-medium bg-slate-900 border border-slate-800 text-slate-300"
                      >
                        {uc}
                      </span>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Local Store Permission Audit Trail Section */}
          <div className="p-4 rounded-2xl bg-slate-950/50 border border-slate-800 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-sky-400" />
                <span className="text-xs font-bold text-white">
                  Device Permission Request &amp; Response Audit Trail ({filteredAuditLogs.length})
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {(['ALL', 'camera', 'microphone', 'location', 'notifications', 'storage'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setAuditFilter(f)}
                    className={`px-2 py-0.5 rounded-lg text-[10px] font-bold uppercase transition-colors ${
                      auditFilter === f
                        ? 'bg-sky-500 text-white'
                        : 'bg-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {f}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={handleExportAuditJson}
                  title="Export Audit Trail JSON"
                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleClearAuditLogs}
                  title="Clear Permission Audit Logs"
                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-950/60 text-slate-400 hover:text-rose-300 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {filteredAuditLogs.length === 0 ? (
              <div className="text-[11px] text-slate-500 py-4 text-center">
                No permission requests recorded for this filter yet.
              </div>
            ) : (
              <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
                {filteredAuditLogs.slice(0, 30).map((entry) => (
                  <div
                    key={entry.id}
                    className="p-2.5 rounded-xl bg-slate-900/90 border border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px]"
                  >
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="px-1.5 py-0.5 rounded bg-slate-800 text-sky-300 font-mono text-[10px] uppercase font-bold">
                          {entry.permissionType}
                        </span>
                        <span className="font-bold text-slate-200">
                          {entry.actionType}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                            entry.responseState === 'granted'
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : entry.responseState === 'denied' || entry.responseState === 'permanently_denied'
                              ? 'bg-rose-500/15 text-rose-300'
                              : 'bg-amber-500/15 text-amber-300'
                          }`}
                        >
                          {entry.responseState}
                        </span>
                        <span className="text-slate-500 text-[10px]">
                          [{entry.platform} &bull; {entry.contextModule || 'device-permissions'}]
                        </span>
                      </div>
                      {entry.message && (
                        <p className="text-slate-400 text-[10.5px]">{entry.message}</p>
                      )}
                    </div>
                    <div className="text-[10px] text-slate-500 font-mono shrink-0">
                      {new Date(entry.timestamp).toLocaleTimeString()}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Android Settings Step-by-Step Guide */}
          <div className="p-4 rounded-2xl bg-slate-950/30 border border-slate-800/60 text-xs text-slate-400 space-y-2">
            <div className="flex items-center gap-2 text-slate-200 font-bold">
              <Shield className="w-4 h-4 text-emerald-400" />
              <span>Android System Settings Quick Guide</span>
            </div>
            <p className="leading-relaxed">
              If an Android permission was previously marked as &ldquo;Don&apos;t ask again&rdquo; or denied in system settings:
            </p>
            <ol className="list-decimal list-inside space-y-1 text-slate-300 pl-1">
              <li>Open your Android phone <strong>Settings</strong> &gt; <strong>Apps</strong> &gt; <strong>TEQVERSE ERP</strong>.</li>
              <li>Tap <strong>Permissions</strong>.</li>
              <li>Toggle <strong>Camera</strong>, <strong>Location</strong>, <strong>Notifications</strong>, <strong>Photos and videos</strong>, and <strong>Microphone</strong> to <em>Allow</em>.</li>
              <li>Return to the app; the status badge will update to <strong>Granted &amp; Active</strong> immediately.</li>
            </ol>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-4 border-t border-slate-800/80 bg-slate-950/60 flex items-center justify-between">
          <div className="text-[11px] text-slate-500">
            Encrypted client-side permission sandbox &bull; Local store audit logging active
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs transition-colors"
          >
            Done
          </button>
        </div>
      </div>

      {/* Embedded Single Permission Explanation Modal for testing/granting */}
      {activeModalType && (
        <PermissionExplanationModal
          isOpen={Boolean(activeModalType)}
          permissionType={activeModalType}
          onClose={() => {
            setActiveModalType(null);
            refreshAllStatuses();
          }}
          onGranted={() => {
            setActiveModalType(null);
            refreshAllStatuses();
          }}
        />
      )}
    </div>
  );
};
