import React from 'react';
import { Camera, Mic, MapPin, Bell, Folder, Settings, ShieldAlert, X, CheckCircle2 } from 'lucide-react';
import { HardwarePermissionType, PermissionState, androidPermissionService } from '../../services/androidPermissionService';

interface PermissionExplanationModalProps {
  isOpen: boolean;
  permissionType: HardwarePermissionType;
  title?: string;
  description?: string;
  onClose: () => void;
  onGranted: () => void;
  onDenied?: () => void;
}

const PERMISSION_CONFIGS: Record<HardwarePermissionType, { title: string; description: string; icon: any; color: string }> = {
  camera: {
    title: 'Camera Access Required',
    description: 'TEQVERSE ERP needs camera permission to perform document OCR scanning and QR code verification. The camera is active only while scanning.',
    icon: Camera,
    color: 'from-sky-500 to-blue-600'
  },
  microphone: {
    title: 'Microphone Access Required',
    description: 'TEQVERSE ERP needs microphone permission for live classroom audio and voice assistant commands. Audio is captured only when active.',
    icon: Mic,
    color: 'from-indigo-500 to-purple-600'
  },
  location: {
    title: 'Location Access Required',
    description: 'TEQVERSE ERP needs location access to track active school bus routes and show your real-time position on the transport map.',
    icon: MapPin,
    color: 'from-emerald-500 to-teal-600'
  },
  notifications: {
    title: 'Notification Permission',
    description: 'Enable notifications to receive instant alerts for fee due dates, exam schedules, attendance status, and emergency school notices.',
    icon: Bell,
    color: 'from-amber-500 to-orange-600'
  },
  storage: {
    title: 'Document Storage Access',
    description: 'TEQVERSE ERP accesses system document storage to upload student records, report cards, and certificates securely.',
    icon: Folder,
    color: 'from-cyan-500 to-blue-600'
  }
};

export const PermissionExplanationModal: React.FC<PermissionExplanationModalProps> = ({
  isOpen,
  permissionType,
  title,
  description,
  onClose,
  onGranted,
  onDenied
}) => {
  const [loading, setLoading] = React.useState(false);
  const [currentState, setCurrentState] = React.useState<PermissionState>('prompt');

  const config = PERMISSION_CONFIGS[permissionType] || PERMISSION_CONFIGS.camera;
  const Icon = config.icon;

  React.useEffect(() => {
    if (isOpen) {
      androidPermissionService.checkPermission(permissionType).then(res => {
        setCurrentState(res.state);
        if (res.state === 'granted') {
          onGranted();
        }
      });
    }
  }, [isOpen, permissionType]);

  if (!isOpen) return null;

  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  const handleRequest = async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      if (currentState === 'permanently_denied') {
        await androidPermissionService.openAppSettings();
        setLoading(false);
        return;
      }

      console.log('[PermissionModal] Requesting permission for:', permissionType);
      const res = await androidPermissionService.requestPermission(permissionType);
      console.log('[PermissionModal] Request result:', JSON.stringify(res));
      setCurrentState(res.state);

      if (res.state === 'granted') {
        onGranted();
        onClose();
      } else if (res.state === 'permanently_denied') {
        setCurrentState('permanently_denied');
        setErrorMessage(res.message || 'Camera is turned off in Android System Settings. Opening Settings...');
        try {
          await androidPermissionService.openAppSettings();
        } catch (setErr: any) {
          setErrorMessage(`[ERR_SETTINGS] ${setErr?.message || setErr}`);
        }
      } else {
        const codePrefix = res.errorCode ? `[${res.errorCode}] ` : (res as any).code ? `[${(res as any).code}] ` : '[ERR_DENIED] ';
        setErrorMessage(`${codePrefix}${res.message || 'Camera permission was denied.'}`);
        if (onDenied) onDenied();
      }
    } catch (err: any) {
      console.error('[PermissionModal] Request error exception:', err);
      setErrorMessage(`[ERR_EXCEPTION] ${err.message || String(err)}`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4 animate-in fade-in duration-200">
      <div className="relative w-full max-w-md overflow-hidden rounded-2xl bg-slate-900 border border-slate-800 text-slate-100 shadow-2xl">
        {/* Top Accent Gradient */}
        <div className={`h-2 w-full bg-gradient-to-r ${config.color}`} />

        <div className="p-6">
          <div className="flex items-start justify-between">
            <div className={`flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br ${config.color} text-white shadow-lg`}>
              <Icon className="h-6 w-6" />
            </div>
            <button
              onClick={onClose}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-200 transition-colors"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <h3 className="mt-4 text-xl font-bold tracking-tight text-white">
            {title || config.title}
          </h3>

          <p className="mt-2 text-sm text-slate-300 leading-relaxed">
            {description || config.description}
          </p>

          {currentState === 'permanently_denied' && (
            <div className="mt-4 flex items-center gap-3 rounded-xl bg-amber-950/50 border border-amber-800/60 p-3 text-xs text-amber-200">
              <ShieldAlert className="h-5 w-5 shrink-0 text-amber-400" />
              <span>
                Permission was previously denied in Android Settings. Please tap below to open App Settings and toggle {permissionType}.
              </span>
            </div>
          )}

          {errorMessage && (
            <div className="mt-4 flex items-center gap-3 rounded-xl bg-red-950/60 border border-red-800/80 p-3 text-xs text-red-200 animate-fadeIn">
              <ShieldAlert className="h-5 w-5 shrink-0 text-red-400" />
              <span>{errorMessage}</span>
            </div>
          )}

          <div className="mt-6 flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-xl border border-slate-700 bg-slate-800/80 py-2.5 px-4 text-sm font-semibold text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
            >
              Cancel
            </button>

            <button
              type="button"
              onClick={handleRequest}
              disabled={loading}
              className={`flex-1 flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r ${config.color} py-2.5 px-4 text-sm font-semibold text-white shadow-lg hover:brightness-110 active:scale-95 transition-all disabled:opacity-50`}
            >
              {loading ? (
                <div className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
              ) : currentState === 'permanently_denied' ? (
                <>
                  <Settings className="h-4 w-4" />
                  <span>Open Settings</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-4 w-4" />
                  <span>Allow Access</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
