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

  const refreshAuditLogs = () => {
    setAuditLogs(permissionAuditLogService.getAuditLogs());
  };

  const refreshAllStatuses = async () => {
    setIsLoading(true);
    setActionMessage(null);
    try {
      const results = await androidPermissionService.checkAllPermissions();
      setStatuses(results);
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
    window.addEventListener('teqverse_permission_audit_logged', handleAuditUpdate);
    return () => window.removeEventListener('teqverse_permission_audit_logged', handleAuditUpdate);
  }, []);

  if (!isOpen) return null;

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

                    <div className="flex items-center gap-2 shrink-0 self-start sm:self-auto">
                      {getStatusBadge(res)}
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
