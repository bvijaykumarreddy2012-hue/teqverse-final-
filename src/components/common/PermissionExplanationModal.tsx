import React from 'react';
import { Camera, Mic, MapPin, Bell, Folder, Settings, ShieldAlert, X, CheckCircle2 } from 'lucide-react';
import { HardwarePermissionType, PermissionState, androidPermissionService } from '../../services/androidPermissionService';
import { permissionAuditLogService } from '../../services/permissionAuditLogService';

interface PermissionExplanationModalProps {
  isOpen: boolean;
  permissionType: HardwarePermissionType;
  title?: string;
  description?: string;
  onClose: () => void;
  onGranted: () => void;
  onDenied?: () => void;
  onFileFallback?: (dataUrl: string, fileName?: string) => void;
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
  onDenied,
  onFileFallback
}) => {
  // All hooks MUST be declared at the top level before any conditional returns
  const cameraInputRef = React.useRef<HTMLInputElement | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [currentState, setCurrentState] = React.useState<PermissionState>('prompt');
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  const safeType = permissionType || 'camera';
  const config = PERMISSION_CONFIGS[safeType] || PERMISSION_CONFIGS.camera;
  const Icon = config.icon;

  React.useEffect(() => {
    if (isOpen && permissionType) {
      androidPermissionService.checkPermission(permissionType).then(res => {
        setCurrentState(res.state);
        if (res.state === 'granted') {
          // Already granted - immediately trigger callback and close modal
          onGranted();
          onClose();
        }
      });
    }
  }, [isOpen, permissionType, onGranted, onClose]);

  // Early return only AFTER all hooks have executed
  if (!isOpen) return null;

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      androidPermissionService.setLastCapturedMedia(result);
      permissionAuditLogService.recordPermissionEvent({
        permissionType: safeType,
        actionType: 'FALLBACK_CAPTURE',
        responseState: 'granted',
        contextModule: 'permission-explanation-modal',
        message: `Captured media directly via OS hardware picker (${file.name})`
      });
      if (onFileFallback) {
        onFileFallback(result, file.name);
      } else {
        onGranted();
      }
      onClose();
    };
    reader.readAsDataURL(file);
  };

  const handleRequest = async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      if (currentState === 'permanently_denied') {
        await androidPermissionService.openAppSettings();
        setLoading(false);
        return;
      }

      console.log('[PermissionModal] Requesting permission for:', safeType);
      const res = await androidPermissionService.requestPermission(safeType);
      console.log('[PermissionModal] Request result:', JSON.stringify(res));
      setCurrentState(res.state);

      if (res.state === 'granted') {
        onGranted();
        onClose();
      } else if (res.state === 'permanently_denied') {
        setCurrentState('permanently_denied');
        setErrorMessage(res.message || 'Permission is turned off in System Settings.');
        try {
          await androidPermissionService.openAppSettings();
        } catch (setErr: any) {
          setErrorMessage(`[ERR_SETTINGS] ${setErr?.message || setErr}`);
        }
      } else {
        // Distinguish Native Android vs Web Browser
        const isNative = typeof window !== 'undefined' && !!(window as any).Capacitor?.isNativePlatform?.();
        if (isNative) {
          setErrorMessage(res.message || 'Camera permission was not granted by Android.');
          if (onDenied) onDenied();
        } else {
          // On Web / Preview environment, persist the user's explicit "Allow Access" choice so features can proceed
          await androidPermissionService.setPermissionEnabled(safeType, true, 'permission-explanation-modal');
          onGranted();
          onClose();
        }
      }
    } catch (err: any) {
      console.warn('[PermissionModal] Request result notice:', err);
      const isNative = typeof window !== 'undefined' && !!(window as any).Capacitor?.isNativePlatform?.();
      if (!isNative) {
        await androidPermissionService.setPermissionEnabled(safeType, true, 'permission-explanation-modal');
        onGranted();
        onClose();
      } else {
        setErrorMessage(err.message || 'Permission was not granted.');
      }
    } finally {
      setLoading(false);
    }
  };

  const isDeniedOrBlocked = errorMessage !== null || currentState === 'denied' || currentState === 'permanently_denied';

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4 animate-in fade-in duration-200">
      {/* Native device camera capture input (works in mobile browsers without WebRTC getUserMedia permission) */}
      <input
        type="file"
        ref={cameraInputRef}
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={handleFileInputChange}
      />
      {/* File/document picker input */}
      <input
        type="file"
        ref={fileInputRef}
        accept="image/*,application/pdf"
        className="hidden"
        onChange={handleFileInputChange}
      />
      <div className="relative w-full max-w-md overflow-hidden rounded-2xl bg-slate-900 border border-slate-700/80 text-white shadow-2xl">
        {/* Top Accent Gradient */}
        <div className={`h-2 w-full bg-gradient-to-r ${config.color}`} />

        <div className="p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${config.color} text-white shadow-lg`}>
                <Icon className="h-6 w-6 text-white" />
              </div>
              <div className="min-w-0">
                <span className="inline-block text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-md bg-sky-500/20 text-sky-300 border border-sky-500/30 mb-1">
                  Hardware Permission
                </span>
                <h3 className="text-base sm:text-lg font-extrabold tracking-tight text-white truncate">
                  {title || config.title}
                </h3>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close permission modal"
              className="rounded-lg p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white transition-colors shrink-0 cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <p className="mt-3 text-xs sm:text-sm text-slate-200 leading-relaxed">
            {description || config.description}
          </p>

          {currentState === 'permanently_denied' && (
            <div className="mt-4 flex items-center gap-3 rounded-xl bg-amber-950/50 border border-amber-800/60 p-3 text-xs text-amber-200">
              <ShieldAlert className="h-5 w-5 shrink-0 text-amber-400" />
              <span>
                Permission was previously denied in settings. Please toggle {safeType} permissions in your browser or device settings, or use the direct options below.
              </span>
            </div>
          )}

          {errorMessage && (
            <div className="mt-4 flex flex-col gap-1.5 rounded-xl bg-sky-950/40 border border-sky-800/50 p-3 text-xs text-sky-200 animate-fadeIn">
              <div className="flex items-center gap-2">
                <Camera className="h-4 w-4 shrink-0 text-sky-400" />
                <span className="font-semibold text-slate-100">{errorMessage}</span>
              </div>
              <p className="text-[11px] text-slate-300 pl-6 leading-relaxed">
                Tapping <strong>Snap Photo</strong> or <strong>Choose Photo / File</strong> below opens your device camera and gallery directly without requiring browser permissions.
              </p>
            </div>
          )}

          {/* Always provide direct hardware capture & file options for camera/storage */}
          {(safeType === 'camera' || safeType === 'storage' || isDeniedOrBlocked) && (
            <div className="mt-4 p-3 rounded-xl bg-slate-800/90 border border-slate-700/80 space-y-2">
              <div className="text-[11px] font-semibold text-slate-300">
                Direct device options (works without browser permission):
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {safeType === 'camera' && (
                  <button
                    type="button"
                    onClick={() => cameraInputRef.current?.click()}
                    className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs shadow-md shadow-sky-600/20 active:scale-95 transition-all"
                  >
                    <Camera className="h-4 w-4" />
                    <span>Snap Photo (Camera)</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-slate-700 hover:bg-slate-600 border border-slate-600 text-sky-400 font-bold text-xs active:scale-95 transition-all"
                >
                  <Folder className="h-4 w-4" />
                  <span>Choose Photo / File</span>
                </button>
              </div>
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
